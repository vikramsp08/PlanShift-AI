"""The accounts server deliberately uses a separate FastAPI app and separate tables."""
from contextlib import asynccontextmanager
from threading import Lock
from typing import Literal
from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, RedirectResponse
from pydantic import BaseModel, ConfigDict, Field
from starlette.middleware.trustedhost import TrustedHostMiddleware
from . import auth, cloud, scoring
from .auth import current_user
from .storage import database, initialize
from .experiment import benchmark, detail, SOURCE, classify


@asynccontextmanager
async def lifespan(app):
    initialize()
    yield


app = FastAPI(title="PlanShift Accounts", version="2.0.0", lifespan=lifespan,
              docs_url=None, redoc_url=None)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=[cloud.HOST] if cloud.ACTIVE else ["localhost", "127.0.0.1"])
app.include_router(auth.router)
app.include_router(scoring.app)
busy = Lock()


@app.middleware("http")
async def protect_workspace(request: Request, call_next):
    if cloud.ACTIVE:
        error = cloud.check_request(request)
        if error:
            return JSONResponse({"detail": error[1]}, status_code=error[0])
    origin = request.headers.get("origin")
    allowed = {"http://127.0.0.1:8003", "http://localhost:8003"}
    if not cloud.ACTIVE and origin and (origin not in allowed or origin != str(request.base_url).rstrip("/")):
        return JSONResponse({"detail": "Use the local PlanShift tab."}, status_code=403)
    if request.method != "GET" and request.headers.get("X-PlanShift") != "accounts":
        return JSONResponse({"detail": "Use the PlanShift app to make changes."}, status_code=403)
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Content-Security-Policy"] = (
        "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; "
        "font-src data:; img-src data:; connect-src 'self'; frame-ancestors 'none'; "
        "base-uri 'none'; form-action 'self'"
    )
    return response


@app.exception_handler(RequestValidationError)
async def invalid_input(request: Request, exc):
    # Avoid echoing any credentials, plan contents or SQL back in validation errors.
    if request.url.path.startswith("/api/auth/"):
        message = "Use a 3–24 character username (letters, numbers, underscores) and a 12–128 character password."
    elif request.url.path == "/queries":
        message = "Enter SQL text and positive, finite execution times in milliseconds."
    else:
        message = "Check the inputs and try again."
    return JSONResponse({"detail": message}, status_code=422)


@app.get("/", include_in_schema=False)
def home():
    return RedirectResponse("/studio")


@app.get("/health")
def health():
    return {"status": "healthy", "edition": "accounts"}


class Run(BaseModel):
    model_config = ConfigDict(extra="forbid")
    student: int = Field(default=50000, ge=1, le=100000, strict=True)
    change: Literal["add", "remove"] = "add"


class QueryCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    query_text: str = Field(min_length=1, max_length=10000, pattern=r"^[^\x00]+$")
    before_ms: float = Field(gt=0, allow_inf_nan=False, ge=0.000001, le=1e12, strict=True)
    after_ms: float = Field(gt=0, allow_inf_nan=False, ge=0.000001, le=1e12, strict=True)


@app.post("/api/studio/runs", status_code=201)
def run(request: Run, user=Depends(current_user)):
    if not busy.acquire(blocking=False):
        raise HTTPException(409, "A benchmark is already running. Try again in a few seconds.")
    try:
        with database() as conn:
            return benchmark(conn, request.student, request.change, scoring.model, user["id"])
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    finally:
        busy.release()


@app.get("/api/studio/runs/{run_id}")
def read_run(run_id: int, user=Depends(current_user)):
    with database() as conn:
        row = conn.execute("""
            SELECT id, query_text, created_at, before_plan, after_plan
            FROM ps_accounts.history WHERE owner_id = %s AND id = %s
            AND before_plan #>> '{PlanShift,source}' = %s
        """, (user["id"], run_id, SOURCE)).fetchone()
    if not row:
        raise HTTPException(404, "No benchmark with that ID.")
    return detail(row)


@app.get("/api/studio/history")
def history(user=Depends(current_user)):
    with database() as conn:
        rows = conn.execute("""
            SELECT id, query_text, before_ms, after_ms, created_at,
                   before_plan #>> '{PlanShift,source}' AS source
            FROM ps_accounts.history WHERE owner_id = %s ORDER BY id DESC LIMIT 100
        """, (user["id"],)).fetchall()
        totals = conn.execute("""
            SELECT count(*) AS total,
              count(*) FILTER (WHERE after_ms - before_ms >= 1 AND after_ms >= 2 * before_ms) AS regressions,
              count(*) FILTER (WHERE after_ms < before_ms) AS improved
            FROM ps_accounts.history WHERE owner_id = %s
        """, (user["id"],)).fetchone()
        version = conn.execute("SHOW server_version").fetchone()["server_version"].split()[0]
    for row in rows:
        row["measured"] = row.pop("source") == SOURCE
        row["status"] = classify(row["before_ms"], row["after_ms"])
    return dict(rows=rows, postgres=version, totals=totals)


@app.post("/queries", status_code=201)
def add_query(query: QueryCreate, user=Depends(current_user)):
    with database() as conn:
        data = conn.execute("""
            INSERT INTO ps_accounts.history(owner_id, query_text, before_ms, after_ms)
            VALUES (%s, %s, %s, %s) RETURNING id, query_text, before_ms, after_ms
        """, (user["id"], query.query_text, query.before_ms, query.after_ms)).fetchone()
    return {"message": "Query added successfully", "data": data}


@app.get("/queries")
def get_queries(user=Depends(current_user)):
    with database() as conn:
        rows = conn.execute("""
            SELECT id, query_text, before_ms, after_ms FROM ps_accounts.history
            WHERE owner_id = %s ORDER BY id
        """, (user["id"],)).fetchall()
    return {"total_queries": len(rows), "queries": rows}


@app.get("/analysis")
def analyze_queries(user=Depends(current_user)):
    rows = get_queries(user)["queries"]
    for row in rows:
        a, b = row["before_ms"], row["after_ms"]
        row.update(query=row.pop("query_text"), ratio=round(b / a, 2),
                   percentage_change=round(100 * (b-a) / a, 2), status=classify(a, b))
    return {"total_queries": len(rows), "total_regressions": sum(
        r["status"] == "Performance Regression" for r in rows), "analysis": rows}
