"""Local accounts. An opaque cookie identifies a revocable database session."""
from collections import defaultdict, deque
import hashlib
import secrets
import threading
import time
import re

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, SecretStr, field_validator
from . import cloud
from .storage import database

router = APIRouter(prefix="/api/auth", tags=["Account"])
COOKIE = "__Host-ps_account" if cloud.ACTIVE else "ps_account_8003"
TTL = 12 * 60 * 60
attempts = defaultdict(deque)
lock = threading.Lock()
slots = threading.BoundedSemaphore(2)


class Credentials(BaseModel):
    model_config = ConfigDict(extra="forbid")
    username: str
    password: SecretStr

    @field_validator("username")
    @classmethod
    def normalize(cls, name):
        name = name.strip().lower()
        if not re.fullmatch("[a-z0-9_]{3,24}", name):
            raise ValueError("Use 3–24 letters, numbers or underscores for your username.")
        return name

    @field_validator("password")
    @classmethod
    def validate_password(cls, value):
        password = value.get_secret_value()
        if not 12 <= len(password) <= 128 or not password.strip():
            raise ValueError("Choose a password with 12–128 characters.")
        return value


def derive(password, salt):
    with slots:
        return hashlib.scrypt(password.encode("utf8"), salt=salt, n=32768, r=8, p=3,
                              dklen=32, maxmem=64 * 1024 * 1024)


def password_hash(password):
    salt = secrets.token_bytes(16)
    return "scrypt-v1$" + salt.hex() + "$" + derive(password, salt).hex()


def authenticate(conn, username, password):
    row = conn.execute("""
        SELECT id, username, password_hash FROM ps_accounts.users WHERE username = %s
    """, (username,)).fetchone()
    # Spend the same password hashing work when the username doesn't exist.
    encoded = row["password_hash"] if row else "scrypt-v1$" + "00" * 16 + "$" + "00" * 32
    version, salt, expected = encoded.split("$")
    actual = derive(password, bytes.fromhex(salt))
    if not secrets.compare_digest(actual, bytes.fromhex(expected)) or not row or version != "scrypt-v1":
        raise HTTPException(401, "Username or password is incorrect.")
    return {"id": row["id"], "username": row["username"]}


def rate_limit(request):
    # One local server process. Bound the number of expensive password operations.
    key = request.client.host if request.client else "local"
    now = time.monotonic()
    with lock:
        recent = attempts[key]
        while recent and recent[0] <= now - 60:
            recent.popleft()
        if len(recent) >= 18:
            raise HTTPException(429, "Too many attempts. Try again in a minute.", headers={"Retry-After": "60"})
        recent.append(now)


def digest(raw):
    return hashlib.sha256(raw.encode("utf8")).digest()


def session_key(raw):
    # Each tab sends this extra value on private requests. After any login change
    # the old tab cannot read or write another account through the new cookie.
    return digest("tab:" + raw).hex()


def issue(conn, request, response, user):
    raw = secrets.token_urlsafe(32)
    previous = request.cookies.get(COOKIE, "")
    conn.execute("DELETE FROM ps_accounts.sessions WHERE digest = %s OR expires_at <= now()",
                 (digest(previous),))
    conn.execute("""
        INSERT INTO ps_accounts.sessions (digest, user_id, expires_at)
        VALUES (%s, %s, now() + %s * interval '1 second')
    """, (digest(raw), user["id"], TTL))
    response.set_cookie(COOKIE, raw, httponly=True, samesite="strict",
                        secure=cloud.ACTIVE or request.url.scheme == "https", path="/", max_age=TTL)
    return {"username": user["username"], "key": session_key(raw)}


def lookup(request):
    raw = request.cookies.get(COOKIE, "")
    if not re.fullmatch(r"[A-Za-z0-9_-]{43}", raw):
        return None
    with database() as conn:
        row = conn.execute("""
            SELECT u.id, u.username FROM ps_accounts.sessions AS s
            JOIN ps_accounts.users AS u ON u.id = s.user_id
            WHERE s.digest = %s AND s.expires_at > now()
        """, (digest(raw),)).fetchone()
    if row:
        return {**row, "key": session_key(raw)}
    return None


def current_user(request: Request):
    user = lookup(request)
    key = request.headers.get("X-PlanShift-Key", "")
    if not user or not secrets.compare_digest(key.encode(), user["key"].encode()):
        raise HTTPException(401, "Sign in again to continue.")
    return user


@router.get("/session")
def session(request: Request):
    user = lookup(request)
    return {"username": user["username"], "key": user["key"]} if user else {"username": None}


@router.post("/signup", status_code=201)
def signup(credentials: Credentials, request: Request, response: Response):
    rate_limit(request)
    cloud.require_invite(request.headers.get("X-PlanShift-Invite", ""))
    hashed = password_hash(credentials.password.get_secret_value())
    with database() as conn:
        user = conn.execute("""
            INSERT INTO ps_accounts.users(username, password_hash) VALUES (%s, %s)
            ON CONFLICT (username) DO NOTHING RETURNING id, username
        """, (credentials.username, hashed)).fetchone()
        if user is None:
            raise HTTPException(409, "That username is taken. Choose another or sign in.")
        return issue(conn, request, response, user)


@router.post("/login")
def login(credentials: Credentials, request: Request, response: Response):
    rate_limit(request)
    with database() as conn:
        user = authenticate(conn, credentials.username, credentials.password.get_secret_value())
        return issue(conn, request, response, user)


@router.post("/logout")
def logout(request: Request, response: Response, user=Depends(current_user)):
    with database() as conn:
        conn.execute("DELETE FROM ps_accounts.sessions WHERE digest = %s AND user_id = %s",
                     (digest(request.cookies[COOKIE]), user["id"]))
    response.delete_cookie(COOKIE, path="/", secure=cloud.ACTIVE, httponly=True, samesite="strict")
    return {"signed_out": True}
