"""Only use the existing project's database connection, never its public routes."""
import logging
from contextlib import contextmanager
from pathlib import Path
import psycopg
from fastapi import HTTPException
from . import cloud

if cloud.ACTIVE:
    from .cloud import connect as get_connection
else:
    from backend.database import get_connection


@contextmanager
def database():
    try:
        with get_connection() as conn:
            yield conn
    except psycopg.errors.UndefinedTable as exc:
        raise HTTPException(409, "Check the demo_students table and database setup.") from exc
    except psycopg.OperationalError as exc:
        raise HTTPException(503, "Database unavailable. Retry shortly." if cloud.ACTIVE else "Database unavailable. Check Docker Desktop and run docker compose up -d.") from exc
    except psycopg.Error as exc:
        logging.warning("PostgreSQL returned %s", exc.sqlstate)
        raise HTTPException(500, "Check database permissions and table structure.") from exc


def initialize():
    script = Path(__file__).with_name("schema.sql").read_text(encoding="utf8")
    with database() as conn:
        conn.execute("SELECT pg_advisory_xact_lock(8057103)")
        if cloud.ACTIVE:
            conn.execute("SET LOCAL statement_timeout = '45s'")
            conn.execute(Path(__file__).with_name("seed_cloud.sql").read_text(encoding="utf8"), prepare=False)
        conn.execute(script, prepare=False)


def import_rows(conn, owner_id):
    """Called from the operator's terminal only. A source row is copied at most once."""
    return conn.execute("""
        INSERT INTO ps_accounts.history
            (owner_id, original_id, query_text, before_ms, after_ms, before_plan, after_plan, created_at)
        SELECT %s, id, query_text, before_ms, after_ms, before_plan, after_plan, COALESCE(created_at, now())
        FROM public.query_performance ORDER BY id
        ON CONFLICT (original_id) DO NOTHING
    """, (owner_id,)).rowcount
