"""Compare two layouts with one snapshot, then save both real plans atomically."""
from statistics import median
from psycopg.types.json import Jsonb
from .ml.engine import predict

SOURCE = 'planshift-studio-v1'
PLAIN = 'SELECT * FROM pg_temp.ps_plain WHERE email = %s'
INDEXED = 'SELECT * FROM pg_temp.ps_indexed WHERE email = %s'
REPEATS = 5


def classify(before, after):
    if after >= 2 * before and after - before >= 1:
        return "Performance Regression"
    if after < before:
        return "Improved"
    if after == before:
        return "No Change"
    return "Minor Slowdown"


def setup(conn):
    conn.execute("SET LOCAL statement_timeout = '30s'")
    conn.execute("SET LOCAL lock_timeout = '3s'")
    conn.execute("SET LOCAL jit = off")
    # Always copy the public table first. Both layouts see the exact same rows.
    size = conn.execute("""
        CREATE TEMP TABLE ps_plain ON COMMIT DROP AS
        SELECT id, name, email, marks FROM public.demo_students ORDER BY id LIMIT 100000
    """).rowcount
    conn.execute("""
        CREATE TEMP TABLE ps_indexed ON COMMIT DROP AS
        SELECT * FROM pg_temp.ps_plain
    """)
    conn.execute("CREATE INDEX ps_email ON pg_temp.ps_indexed(email)")
    conn.execute("ANALYZE pg_temp.ps_plain")
    conn.execute("ANALYZE pg_temp.ps_indexed")
    return size


def explain(conn, sql, email, measure=False):
    # sql is one of two fixed statements. Only the email is bound as a value.
    prefix = "EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) " if measure else "EXPLAIN (FORMAT JSON) "
    row = conn.execute(prefix + sql, (email,), prepare=False).fetchone()
    return row["QUERY PLAN"][0]


def summarize(runs, estimate, meta):
    times = [r["Execution Time"] for r in runs]
    value = median(times)
    if value <= 0:
        raise ValueError("Median below clock resolution. Run the benchmark again.")
    if any(r["Plan"]["Actual Rows"] != 1 for r in runs):
        raise ValueError("Expected exactly one match. Check the student number and demo data.")
    selected = runs[times.index(value)]
    return {**selected, "PlanShift": {**meta, "trials_ms": times, "estimate": estimate}}


def benchmark(conn, student, change, model, owner_id):
    with conn.transaction():
        count = setup(conn)
        email = f"student{student}@example.com"
        queries = (PLAIN, INDEXED) if change == "add" else (INDEXED, PLAIN)
        estimates = [explain(conn, sql, email) for sql in queries]
        # Freeze the prediction BEFORE either layout is timed.
        prediction = predict(*estimates, model)
        for sql in queries:
            explain(conn, sql, email, True)  # warm up once
        samples = [[], []]
        for i in range(REPEATS):
            for j in ((0, 1) if i % 2 == 0 else (1, 0)):
                samples[j].append(explain(conn, queries[j], email, True))
        meta = dict(source=SOURCE, student=student, change=change, rows=count,
                    prediction=prediction, postgres=conn.info.server_version)
        before, after = [summarize(r, e, meta) for r, e in zip(samples, estimates)]
        canonical = f"SELECT * FROM demo_students WHERE email = '{email}'"
        row = conn.execute("""
            INSERT INTO ps_accounts.history
                (owner_id, query_text, before_ms, after_ms, before_plan, after_plan)
            VALUES (%s, %s, %s, %s, %s, %s) RETURNING id, created_at
        """, (owner_id, canonical, before['Execution Time'], after['Execution Time'],
              Jsonb(before), Jsonb(after))).fetchone()
        return detail({**row, 'query_text': canonical, 'before_plan': before, 'after_plan': after})


def detail(row):
    before, after = row["before_plan"], row["after_plan"]
    a, b = before["Execution Time"], after["Execution Time"]
    return dict(id=row["id"], query=row["query_text"], created_at=row["created_at"],
                before=before, after=after, status=classify(a, b), change_pct=100*(b-a)/a)
