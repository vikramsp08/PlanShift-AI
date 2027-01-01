"""Optional live integration suite. Use only a disposable, empty planshift_test_* database."""
import os
import secrets
import unittest
from unittest.mock import patch

DSN = os.environ.get("PLANSHIFT_TEST_DSN")
BASE = "http://127.0.0.1:8003"
HEADERS = {"X-PlanShift": "accounts", "Origin": BASE}


@unittest.skipUnless(DSN, "Requires a disposable PLANSHIFT_TEST_DSN")
class Accounts(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        import psycopg
        from psycopg.rows import dict_row
        from fastapi.testclient import TestClient
        from planshift_accounts.api import app
        from planshift_accounts import auth

        def connect():
            return psycopg.connect(DSN, row_factory=dict_row)

        cls.connect = staticmethod(connect)
        with connect() as db:
            if not db.info.dbname.startswith("planshift_test_"):
                raise RuntimeError("Use a disposable database named planshift_test_*")
            if db.execute("SELECT to_regclass('public.demo_students') AS t").fetchone()['t']:
                raise RuntimeError("This test needs a fresh database")
            db.execute("""
                CREATE TABLE public.demo_students AS
                  SELECT i AS id, ('Student_' || i)::varchar(100) AS name,
                    ('student'||i||'@example.com')::varchar(150) AS email, (i%101)::int AS marks
                  FROM generate_series(1,100000) AS i;
                CREATE INDEX idx_demo_students_email ON public.demo_students(email);
                CREATE TABLE public.query_performance(
                    id bigint PRIMARY KEY, query_text text, before_ms float8, after_ms float8,
                    before_plan jsonb, after_plan jsonb, created_at timestamptz default now()
                );
                INSERT INTO public.query_performance(id,query_text,before_ms,after_ms)
                    SELECT i, 'legacy ' || i, 100, 250 FROM generate_series(1,8) AS i
            """)
        cls.enterClassContext(patch("planshift_accounts.storage.get_connection", connect))
        cls.client = cls.enterClassContext(TestClient(app, base_url=BASE))
        auth.attempts.clear()

    def setUp(self):
        from planshift_accounts import auth
        self.client.cookies.clear()
        auth.attempts.clear()
        self.password = secrets.token_urlsafe(20)

    def credentials(self):
        return {"username": "u_" + secrets.token_hex(4), "password": self.password}

    def register(self):
        credentials = self.credentials()
        r = self.client.post("/api/auth/signup", json=credentials, headers=HEADERS)
        self.assertEqual(r.status_code, 201, r.text)
        headers = {**HEADERS, "X-PlanShift-Key": r.json()["key"]}
        return credentials, headers

    def test_anon_denied(self):
        for path in ["/queries", "/analysis", "/api/studio/history", "/api/studio/runs/1"]:
            self.assertEqual(self.client.get(path).status_code, 401)
        for path, body in [("/queries", {"query_text":"SELECT 1","before_ms":4,"after_ms":1}),
                           ("/api/studio/runs", {}), ("/api/predict", {"before":{}, "after":{}})]:
            self.assertEqual(self.client.post(path, json=body, headers=HEADERS).status_code, 401)

    def test_bad_inputs_and_cross_site(self):
        c = self.credentials()
        for headers in [{}, {**HEADERS, "Origin":"http://localhost:8002"}]:
            self.assertEqual(self.client.post("/api/auth/signup",json=c,headers=headers).status_code,403)
        for changes in [dict(password="too short"),dict(username="a/b"),dict(owner_id=1)]:
            r = self.client.post("/api/auth/signup", json={**c,**changes}, headers=HEADERS)
            self.assertEqual(r.status_code,422)
            self.assertNotIn(self.password,r.text)

    def test_session_logout_expiry(self):
        from planshift_accounts.auth import COOKIE, digest
        c,h = self.register()
        old_cookie = self.client.cookies.get(COOKIE)
        self.assertEqual(self.client.get("/api/auth/session").json()["username"], c["username"])
        self.assertEqual(self.client.post("/api/auth/logout", headers=h).status_code,200)
        self.client.cookies.set(COOKIE,old_cookie)
        self.assertEqual(self.client.get("/queries", headers=h).status_code,401)
        self.client.cookies.clear()
        bad = self.client.post("/api/auth/login",json={**c,"password":"incorrect_value_99"},headers=HEADERS)
        self.assertEqual(bad.status_code,401)
        r = self.client.post("/api/auth/login",json=c,headers=HEADERS)
        self.assertEqual(r.status_code,200)
        self.assertIn("httponly",r.headers["set-cookie"].lower())
        self.assertIn("samesite=strict",r.headers["set-cookie"].lower())
        self.assertNotEqual(old_cookie,self.client.cookies.get(COOKIE))
        with self.connect() as db:
            db.execute("UPDATE ps_accounts.sessions SET expires_at=now() WHERE digest=%s",
                       (digest(self.client.cookies.get(COOKIE)),))
        self.assertIsNone(self.client.get("/api/auth/session").json()["username"])

    def test_no_duplicates_or_plaintext(self):
        c,h = self.register()
        duplicate = self.client.post("/api/auth/signup",json={**c,"username":c["username"].upper()},headers=HEADERS)
        self.assertEqual(duplicate.status_code,409)
        with self.connect() as db:
            row=db.execute("SELECT password_hash FROM ps_accounts.users WHERE username=%s",(c["username"],)).fetchone()
            self.assertNotIn(self.password, row["password_hash"])
            self.assertTrue(row["password_hash"].startswith("scrypt-v1$"))

    def test_isolation(self):
        a,ha=self.register()
        body = {"query_text":"SELECT 'alpha'", "before_ms":5, "after_ms":20}
        self.assertEqual(self.client.post("/queries",json=body,headers=ha).status_code,201)
        self.assertEqual(self.client.post("/queries",json={**body,"owner_id":1},headers=ha).status_code,422)
        row=self.client.post("/api/studio/runs",json={"change":"remove"},headers=ha)
        self.assertEqual(row.status_code,201,row.text[:160])
        path="/api/studio/runs/"+str(row.json()["id"])
        self.assertEqual(self.client.get(path,headers=ha).json(),row.json())
        b,hb=self.register()
        self.assertEqual(self.client.get(path,headers=hb).status_code,404)
        self.assertEqual(self.client.get("/queries",headers=hb).json()["total_queries"],0)
        self.assertEqual(self.client.get("/analysis",headers=hb).json()["analysis"],[])
        self.assertEqual(self.client.get("/api/studio/history",headers=hb).json()["totals"]["total"],0)
        self.assertEqual(self.client.post("/queries",json=body,headers=ha).status_code,401)
        again=self.client.post("/api/auth/login",json=a,headers=HEADERS)
        self.assertEqual(self.client.get("/queries",headers={**HEADERS,"X-PlanShift-Key":again.json()["key"]}).json()["total_queries"],2)
        with self.connect() as db:
            self.assertEqual(db.execute("SELECT count(*) AS n FROM public.query_performance").fetchone()["n"],8)
            self.assertEqual(db.execute("SELECT count(*) AS n FROM public.demo_students").fetchone()["n"],100000)

    def test_operator_copy(self):
        from planshift_accounts.storage import import_rows
        a,h=self.register()
        with self.connect() as db:
            user=db.execute("SELECT id FROM ps_accounts.users WHERE username=%s",(a["username"],)).fetchone()
            self.assertEqual(import_rows(db,user["id"]),8)
            self.assertEqual(import_rows(db,user["id"]),0)
        self.assertEqual(self.client.get("/queries",headers=h).json()["total_queries"],8)
        b,hb=self.register()
        self.assertEqual(self.client.get("/queries",headers=hb).json()["total_queries"],0)

    def test_throttling(self):
        from planshift_accounts import auth
        import time
        # Simulate an already-full login window without exercising repeated logins.
        with patch.object(auth,"attempts") as attempts:
            attempts.__getitem__.return_value=[time.monotonic()]*18
            r=self.client.post("/api/auth/login",json=self.credentials(),headers=HEADERS)
            self.assertEqual(r.status_code,429)
