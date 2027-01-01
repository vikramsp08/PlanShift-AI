r"""Windows launch command: .venv\Scripts\python.exe -m planshift_accounts"""
import getpass
import os
import sys
import threading
import time
import urllib.request
import webbrowser

import uvicorn
from fastapi import HTTPException
from .api import app
from .auth import authenticate
from .storage import database, import_rows, initialize

URL = "http://127.0.0.1:8003/studio"


def open_when_ready():
    for _ in range(60):
        time.sleep(.2)
        try:
            with urllib.request.urlopen("http://127.0.0.1:8003/health", timeout=1) as response:
                if b'"accounts"' in response.read():
                    webbrowser.open(URL)
                    return
        except OSError:
            continue


def import_history():
    print("Only use this on your own local database. Original rows will remain unchanged.")
    name = input("Your new PlanShift username: ").strip().lower()
    password = getpass.getpass("Account password (hidden): ")
    with database() as conn:
        user = authenticate(conn, name, password)
        if conn.execute("SELECT to_regclass('public.query_performance') AS legacy").fetchone()["legacy"] is None:
            print("No legacy public.query_performance table found. Fresh installs can skip this import.")
            return
        count = conn.execute("""
            SELECT count(*) AS n FROM public.query_performance p
            WHERE NOT EXISTS (SELECT 1 FROM ps_accounts.history h WHERE h.original_id=p.id)
        """).fetchone()["n"]
        if not count:
            print("No new records to import.")
            return
        answer = input(f"Copy {count} original records into @{name}? Type YES to continue: ")
        if answer.strip() != "YES":
            print("Cancelled. No records copied.")
            return
        copied = import_rows(conn, user["id"])
    print(f"Copied {copied} records into @{name}. Refresh your dashboard.")


if __name__ == "__main__":
    try:
        if sys.argv[1:] == ["import-history"]:
            initialize()
            import_history()
        elif sys.argv[1:]:
            raise SystemExit("Use python -m planshift_accounts [import-history]")
        else:
            print("Open " + URL, flush=True)
            if not os.getenv("PLANSHIFT_NO_BROWSER"):
                threading.Thread(target=open_when_ready, daemon=True).start()
            uvicorn.run(app, host="127.0.0.1", port=8003, proxy_headers=False)
    except HTTPException as exc:
        sys.exit(exc.detail)
