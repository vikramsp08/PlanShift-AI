# PlanShift AI

**Which SQL queries should you retest first after changing a PostgreSQL index?**

PlanShift ranks before-and-after query plans by slowdown risk. You can inspect the plan changes, choose a test budget and check the predictions against measured execution times.

**Stack** · Python 3.12 · FastAPI · PostgreSQL 17 · psycopg 3 · React · scikit-learn · Docker Compose

## Try it in two minutes

Open [PlanShift.html](planshift_accounts/PlanShift.html) locally in Chrome or Edge after downloading the repository. The offline demo includes a trained random forest, sample plans and evaluation results. No account or database is needed for this walkthrough.

1. In **Demo study**, choose **Random forest** and set the test budget to **25%**. The selected 90 tests cover 90 of 103 regressions.
2. In **Demo queries**, open **H-001 · Account history**. The lookup changed from a bitmap index scan to a sequential scan. Median runtime rose from 0.043 ms to 5.711 ms.
3. Review **Optimization recommendations**. For H-001, compare the original lookup index with a candidate on `(agent_id, day DESC)` in a test database. PlanShift never applies the suggestion.
4. Increase the budget to **30%**. In this dataset, the next 18 tests catch the remaining 13 regressions.

## How it works

| Stage | What PlanShift does |
| --- | --- |
| Compare | Reads PostgreSQL `EXPLAIN (FORMAT JSON)` plans for the same query before and after a change. |
| Rank | Extracts 63 features from operator counts, tree structure, estimated costs and row counts. A 96-tree random forest scores each pair. |
| Explain | Highlights changes in scans, sorting and joins. Separate rules suggest experiments to try. |
| Measure | Runs a fixed email lookup against two temporary copies of up to 100,000 demo rows. One copy has an email index. The original table stays unchanged. |
| Review | Stores each signed-in user's benchmark results and manual timings separately. Export benchmark evidence as JSON or the demo queue as CSV. |

The live benchmark scores both estimated plans **before** timing the lookups. It warms up each layout once, alternates execution order and records the median of five trials per layout. A regression requires both **at least 2× the original runtime** and **an increase of at least 1 ms**. Setup and index creation time are excluded.

Plan lab accepts JSON plans. Manual SQL entries are stored as text. Neither feature executes user-submitted SQL. Remove sensitive literals before saving or sharing results.

## Evaluation

PostgreSQL 17.9 ran generated workloads. Storefront and Transit provided 720 training pairs. Helpdesk provided 360 held-out pairs, including 103 measured regressions. Each method selected 90 pairs for testing.

| Ranking method | Regressions caught | Recall | Precision |
| --- | ---: | ---: | ---: |
| Random forest | 90 / 103 | 87.4% | 100.0% |
| XGBoost | 89 / 103 | 86.4% | 98.9% |
| PyTorch MLP | 89 / 103 | 86.4% | 98.9% |
| Estimated cost ratio | 84 / 103 | 81.6% | 93.3% |

The forest caught six more regressions than the cost baseline at this budget. It still missed 13. These results describe a generated workload with recurring query patterns and reused measurements. Real workloads can differ with cache state, data distribution and concurrency. Use the score to prioritize testing. It does not predict an exact runtime or a calibrated probability.

[Evaluation report](planshift_accounts/artifacts/report.json) · [Feature extraction](planshift_accounts/ml/engine.py) · [Training code](planshift_accounts/ml/train.py)

## Run the full application on Windows

Use Python 3.12 and Docker Desktop with Linux containers. Open PowerShell in the project root. Docker runs PostgreSQL. The FastAPI server runs in your local Python environment and serves the prebuilt React interface.

### 1. Install Python dependencies

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

### 2. Start PostgreSQL

For a fresh setup, the following creates a local password only if `.env` is missing. Keep your existing password when reusing a Docker volume.

```powershell
if (-not (Test-Path .env)) {
    "POSTGRES_PASSWORD=$([guid]::NewGuid().ToString('N'))" | Set-Content -Encoding ascii .env
}
docker compose up -d
docker compose exec -T db pg_isready -U planshift -d planshift
```

Wait until PostgreSQL reports that it is accepting connections. The database and role are both `planshift`. The host connection uses `127.0.0.1:5433`. Keep `.env` private.

### 3. Seed a fresh demo database

Skip this step if `public.demo_students` already contains the 100,000 demo students. This script creates and populates the table only when it is absent.

```powershell
@'
DO $demo$
BEGIN
  IF to_regclass('public.demo_students') IS NULL THEN
    CREATE TABLE public.demo_students (
      id SERIAL PRIMARY KEY,
      name VARCHAR(100),
      email VARCHAR(150),
      marks INT
    );
    INSERT INTO public.demo_students (name, email, marks)
    SELECT 'Student_' || i, 'student' || i || '@example.com', (i * 37) % 101
    FROM generate_series(1, 100000) AS i;
    CREATE INDEX idx_demo_students_email ON public.demo_students(email);
    ANALYZE public.demo_students;
  END IF;
END;
$demo$;
SELECT count(*) FROM public.demo_students;
'@ | docker compose exec -T db psql -v ON_ERROR_STOP=1 -U planshift -d planshift
```

### 4. Start PlanShift

```powershell
.\.venv\Scripts\python.exe -m planshift_accounts
```

Open [the local dashboard](http://127.0.0.1:8003/studio) and choose **Create account**. The app creates its account and history tables on startup. Try student `50000`, run **Add index**, then **Remove index**. Compare the scan types and median times. Reload the dashboard to verify that your history persists.

For later sessions, start Docker Desktop and run `docker compose up -d` followed by the Python command above. Use Ctrl+C to stop the app and `docker compose stop` to stop the database.

## Development

| Path | Role |
| --- | --- |
| `backend/database.py` | Existing PostgreSQL connection helper |
| `planshift_accounts/api.py` | Account-aware FastAPI application |
| `planshift_accounts/auth.py` | Password hashing, session validation and sign-out |
| `planshift_accounts/experiment.py` | Controlled benchmark and saved evidence |
| `planshift_accounts/frontend/src/` | React interface and recommendation rules |
| `planshift_accounts/ml/` | Workload generator, model training and inference |
| `planshift_accounts/tests/` | Model, benchmark and account isolation tests |

Run the standard test suite from the project root.

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s planshift_accounts/tests
```

The 18 model and benchmark tests can run without a database. Seven account integration tests additionally require `httpx` and `PLANSHIFT_TEST_DSN` pointing to a fresh disposable PostgreSQL database named `planshift_test_*`. The fixture creates tables. Never use the working database for these tests.

For frontend changes, install Node.js 22.12 or later and run these commands.

```powershell
Set-Location .\planshift_accounts\frontend
npm ci
node test.mjs
node test-advice.mjs
npm run build
```

See the [Accounts guide](planshift_accounts/README.md) for optional training, troubleshooting and importing legacy history.

## Deployment scope

This edition runs locally. Use the Accounts server on port 8003. The older `backend.main` prototype has shared endpoints and should stay stopped when demonstrating separate accounts. Anyone with database administrator access can inspect stored records. Review authentication, HTTPS, access controls and secret management before exposing the service publicly.

