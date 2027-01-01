"""Generate a controlled workload. Only temporary tables and generated SELECTs are used."""

import argparse
import gzip
import json
import os
import random
import statistics
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
# Domain, fact table, dimension, foreign key, categorical key, measure, rows, seed
DOMAINS = [
    ("Storefront", "orders", "customers", "customer_id", "status", "amount", 51000, 19),
    ("Transit", "trips", "drivers", "driver_id", "zone", "distance", 72000, 43),
    ("Helpdesk", "tickets", "agents", "agent_id", "priority", "minutes", 88000, 86),
]
LAYOUTS = {
    "standard": ("owner", "day", "queue"),
    "no_owner": ("day", "queue"),
    "no_day": ("owner", "queue"),
    "composite": ("owner_day", "queue_day"),
    "covering": ("owner_day", "day", "queue_day", "value"),
    "minimal": (),
}
CHANGES = [
    ("Drop lookup index", "standard", "no_owner"),
    ("Drop date index", "standard", "no_day"),
    ("Use composite keys", "standard", "composite"),
    ("Add covering indexes", "standard", "covering"),
    ("Remove secondary indexes", "standard", "minimal"),
    ("Simplify index set", "covering", "standard"),
]
REPEATS = 5


def setup(domain):
    name, fact, dim, fk, key, val, n, seed = domain
    # Integer arithmetic makes the data independent of PostgreSQL's random seed.
    skew = {"Storefront": 9, "Transit": 5, "Helpdesk": 3}[name]
    return [
        "SET LOCAL jit = off",
        "SET LOCAL work_mem = '16MB'",
        "SET LOCAL max_parallel_workers_per_gather = 0",
        "SET LOCAL statement_timeout = '60s'",
        "SET LOCAL search_path = pg_temp, pg_catalog",
        f"CREATE TEMP TABLE {dim} (id integer PRIMARY KEY, region integer, team integer) ON COMMIT DROP",
        f"INSERT INTO {dim} SELECT i, (i*{seed})%13, (i*31)%97 FROM generate_series(1,3000) g(i)",
        f"CREATE TEMP TABLE {fact} (id integer PRIMARY KEY, {fk} integer, day integer, {key} integer, {val} integer, note text) ON COMMIT DROP",
        f"""INSERT INTO {fact}
        SELECT i, CASE WHEN i%{skew}=0 THEN 1 ELSE 1+(i*{seed}+i/7)%3000 END,
        (i*113+i/23+{seed})%730, (i*47+i/11+{seed})%17,
        1+(i*83+i/3+{seed})%12000, repeat('z', 40)
        FROM generate_series(1,{n}) g(i)""",
        f"ANALYZE {dim}",
        f"ANALYZE {fact}",
    ]


def indexes(domain, layout):
    _, fact, _, fk, key, val, *_ = domain
    specs = {
        "owner": fk,
        "day": "day",
        "queue": key,
        "value": val,
        "owner_day": f"{fk}, day DESC) INCLUDE ({val}",
        "queue_day": f"{key}, day DESC) INCLUDE ({val}",
    }
    return [f"CREATE INDEX ix_{fact}_{k} ON {fact} ({specs[k]})" for k in LAYOUTS[layout]]


def workload(domain):
    name, fact, dim, fk, key, val, _, seed = domain
    items = []
    for j, width in enumerate([1, 3, 9, 27, 84, 270]):
        actor = 1 if j == 5 else 23 + j * seed
        category, start, limit = (seed + 3 * j) % 17, 20 + j * 29, 10 + 9 * j
        dates = f"day BETWEEN {start} AND {start + width - 1}"
        join = f"{fact} f JOIN {dim} d ON f.{fk}=d.id"
        samples = [
            (
                "Account history",
                f"SELECT id, day, {val} FROM {fact} WHERE {fk}={actor} ORDER BY day DESC LIMIT {limit}",
            ),
            ("Date totals", f"SELECT {key}, sum({val}) FROM {fact} WHERE {dates} GROUP BY {key}"),
            (
                "Queue overview",
                f"SELECT id, day FROM {fact} WHERE {key}={category} AND {dates} ORDER BY day DESC LIMIT {limit}",
            ),
            (
                "Regional report",
                f"SELECT d.region, avg(f.{val}) FROM {join} WHERE {dates} GROUP BY d.region",
            ),
            (
                "Value search",
                f"SELECT id, {val} FROM {fact} WHERE {val} BETWEEN 2300 AND {2300 + width * 3} ORDER BY {val} LIMIT {limit}",
            ),
            (
                "Account range",
                f"SELECT {fk}, max(day) FROM {fact} WHERE {fk} BETWEEN {actor} AND {actor + width} GROUP BY {fk}",
            ),
            (
                "Latest records",
                f"SELECT id, day, {val} FROM {fact} WHERE {key}={category} ORDER BY day DESC LIMIT {limit}",
            ),
            (
                "Team lookup",
                f"SELECT d.id, count(*) FROM {join} WHERE d.team={seed + j} AND f.{val}>300 GROUP BY d.id",
            ),
            (
                "Daily breakdown",
                f"SELECT day, count(*) FROM {fact} WHERE {dates} AND {val}>500 GROUP BY day ORDER BY day",
            ),
            ("Account total", f"SELECT sum({val}) FROM {fact} WHERE {fk}={actor} AND day>={start}"),
        ]
        # Two query families are exclusive to the held-out schema.
        if name == "Helpdesk":
            samples[3] = (
                "Regional backlog",
                f"SELECT d.region, f.{key}, count(*) FROM {join} WHERE {dates} GROUP BY d.region, f.{key} HAVING count(*)>1",
            )
            samples[9] = (
                "Escalation check",
                f"SELECT EXISTS (SELECT 1 FROM {fact} WHERE {fk}={actor} AND {key}={category} AND day>={start})",
            )
        items.extend(samples)
    return items


def schedule(domain):
    """Yield SQL and an optional result tag. Every query gets a warm-up and five trials."""
    for sql in setup(domain):
        yield sql, None
    rng = random.Random(domain[-1])
    queries = workload(domain)
    for layout in LAYOUTS:
        creates = indexes(domain, layout)
        for sql in creates:
            yield sql, None
        for trial in range(-1, REPEATS):
            order = list(range(len(queries)))
            rng.shuffle(order)
            for i in order:
                sql = queries[i][1]
                prefix = (
                    "EXPLAIN (FORMAT JSON) "
                    if trial == -1
                    else "EXPLAIN (ANALYZE, TIMING OFF, FORMAT JSON) "
                )
                if trial == -1:
                    yield prefix + sql, (layout, i, "plan")
                    yield "EXPLAIN (ANALYZE, TIMING OFF, FORMAT JSON) " + sql, None
                else:
                    yield prefix + sql, (layout, i, "time")
        for create in creates:
            yield "DROP INDEX pg_temp." + create.split()[2], None


def measure(domain, results):
    stats = {}
    for (layout, i, kind), result in results:
        record = stats.setdefault((layout, i), {"trials": []})
        if kind == "plan":
            record["plan"] = result["Plan"]
        else:
            record["trials"].append(result["Execution Time"])
    for rec in stats.values():
        if len(rec["trials"]) != REPEATS:
            raise ValueError("Incomplete timing sample")
        rec["ms"] = statistics.median(rec["trials"])
    rows = []
    for change, before, after in CHANGES:
        for i, (title, sql) in enumerate(workload(domain)):
            rows.append(
                dict(
                    id=f"{domain[0][0]}-{len(rows) + 1:03}",
                    domain=domain[0],
                    title=title,
                    table=domain[1],
                    sql=sql,
                    change=change,
                    before=stats[before, i],
                    after=stats[after, i],
                    oldLayout=before,
                    newLayout=after,
                )
            )
    return rows


def collect(dsn):
    import psycopg

    rows = []
    with psycopg.connect(dsn, autocommit=True, prepare_threshold=None) as conn:
        version = conn.execute("SHOW server_version").fetchone()[0]
        for domain in DOMAINS:
            print("Measuring", domain[0], flush=True)
            with conn.transaction():

                def results():
                    for sql, tag in schedule(domain):
                        cur = conn.execute(sql)
                        if tag:
                            yield tag, cur.fetchone()[0][0]

                rows.extend(measure(domain, results()))
    return version, rows


def save(path, version, rows):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    with gzip.open(path, "wt", encoding="utf8") as out:
        json.dump(
            {"postgres": version, "repeats": REPEATS, "rows": rows}, out, separators=(",", ":")
        )
    print("Saved", len(rows), "comparisons to", path)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", default=ROOT / "data" / "local.json.gz")
    args = parser.parse_args()
    if not os.getenv("PLANSHIFT_DSN"):
        parser.error("Set PLANSHIFT_DSN to a disposable PostgreSQL test database.")
    save(args.out, *collect(os.environ["PLANSHIFT_DSN"]))
