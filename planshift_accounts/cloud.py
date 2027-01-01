"""Opt-in hosted mode for one Render web service and a separate Neon database."""
import os
import re
import secrets
from urllib.parse import urlsplit

import psycopg
from fastapi import HTTPException
from psycopg.rows import dict_row

ACTIVE = os.getenv("PLANSHIFT_CLOUD") == "1"
HOST = os.getenv("RENDER_EXTERNAL_HOSTNAME", "").lower()
ORIGIN = f"https://{HOST}"
MAX_BODY = 3_200_000


def validate():
    if not ACTIVE:
        if os.getenv("RENDER") == "true":
            raise RuntimeError("Set PLANSHIFT_CLOUD=1 on the hosted service.")
        return
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]*[.]onrender[.]com", HOST):
        raise RuntimeError("Use the Render web service hostname.")
    if len(os.getenv("PLANSHIFT_INVITE_CODE", "").strip()) < 20:
        raise RuntimeError("Configure a random PLANSHIFT_INVITE_CODE of 20+ characters.")
    try:
        url = urlsplit(os.environ["DATABASE_URL"])
        valid = (url.scheme in ("postgresql", "postgres") and url.username and url.password
                 and url.hostname and url.hostname.endswith(".neon.tech")
                 and "-pooler." not in url.hostname and url.path.strip("/"))
    except (ValueError, KeyError):
        valid = False
    if not valid:
        raise RuntimeError("Set DATABASE_URL to the direct Neon connection URL with pooling off.")


def connect():
    return psycopg.connect(
        os.environ["DATABASE_URL"], row_factory=dict_row, connect_timeout=12,
        sslmode="verify-full", sslrootcert="system", prepare_threshold=None,
        application_name="planshift",
    )


def require_invite(code):
    if ACTIVE and not secrets.compare_digest(
        code.encode("utf-8"), os.environ["PLANSHIFT_INVITE_CODE"].encode("utf-8")
    ):
        raise HTTPException(403, "Enter a valid workspace invite code.")


def check_request(request):
    if request.headers.get("host", "").lower() not in (HOST, HOST + ":443"):
        return 400, "Invalid host."
    origin = request.headers.get("origin")
    if origin != ORIGIN and (origin is not None or request.method not in ("GET", "HEAD")):
        return 403, "Open the hosted PlanShift workspace in its own tab."
    if request.method == "POST":
        length = request.headers.get("content-length", "")
        if (not length.isascii() or not length.isdigit() or len(length) > 8
                or "transfer-encoding" in request.headers):
            return 411, "Use a request with a known length."
        limit = MAX_BODY if request.url.path in ("/api/predict", "/api/rank") else 65536
        if int(length) > limit:
            return 413, "Request too large."
    return None


validate()
