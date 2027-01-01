# PlanShift AI

**Which PostgreSQL queries should you retest first after an index change?** PlanShift compares the old and new query plans, then ranks queries by how likely they are to slow down.

**[Try the public demo](https://vikramsp08.github.io/PlanShift-AI/)** (no login) · [Hosted workspace](https://planshift-ai.onrender.com/studio) (invite required for signup) · [Run locally](#run-locally)

With a budget of **90 tests out of 360**, the random forest caught **90 of 103 regressions** on a generated Helpdesk workload. Ranking by estimated cost change caught 84 at the same budget.

[![Helpdesk evaluation. Each mark represents one plan pair, ordered down the columns by risk. The top 90 caught 90 regressions. The remaining pairs contained 13 missed regressions and 257 cases without a regression.](assets/coverage.svg)](https://vikramsp08.github.io/PlanShift-AI/)

## Try the demo in two minutes

1. Open **Demo study**, select **Random forest** and set the test budget to **25%**. The queue shows the 90 highest-ranked pairs.
2. In **Demo queries**, open **H-001 · Account history**. After the lookup index was dropped, PostgreSQL switched from a bitmap index scan to a sequential scan. Median execution time rose from **0.043 ms to 5.711 ms**.
3. Return to **Demo study** and set the budget to **30%**. The next 18 tests catch all 13 remaining regressions in this dataset.

The public demo runs in your browser. To use it offline, download the repository and open [PlanShift.html](planshift_accounts/PlanShift.html) locally. For live PostgreSQL benchmarks and saved history, use the hosted workspace or run the app locally. Local and hosted accounts are separate.

## How PlanShift decides what to test

1. **Compare plans.** Plan lab takes two PostgreSQL `EXPLAIN (FORMAT JSON)` plans for the same query. It highlights changes in scan types, joins, sorts and estimated cost.
2. **Rank the pairs.** A 96-tree random forest scores 63 features drawn from plan structure, operators and planner estimates. Measured times supply the training labels. The model sees only the plans when it scores a new pair.
3. **Check the outcome.** A measured regression requires both a runtime of at least **2×** the original and an increase of at least **1 ms**. Separate rules suggest experiments, such as testing whether a composite index could avoid a sort.

The risk score sets test priority. It does not estimate runtime or give a calibrated probability. PlanShift never applies its index recommendations.

## Run a live benchmark

In **Benchmark**, keep student `50000` and run **Add index**, then **Remove index**. Choose **Compare plans** to inspect the change, or **Save JSON** to export the plans and timings.

| One hosted example on PostgreSQL 18.7 | Before | After |
| --- | ---: | ---: |
| Add email index | Sequential scan · 6.664 ms | Index scan · 0.029 ms |
| Remove email index | Index scan · 0.032 ms | Sequential scan · 6.686 ms |

Each run compares a fixed email lookup on two temporary copies of up to 100,000 generated rows. Only one copy has an email index. The app scores the estimated plans first, warms up each layout once, then alternates the execution order and reports the **median of five trials** per layout. Timings exclude setup and index creation. The original table and its indexes stay unchanged.

These two runs illustrate one lookup. Results vary with data distribution, cache state and concurrent activity. The evaluation below uses a separate dataset.

## Evaluation

PostgreSQL 17.9 ran three generated workloads. The models trained on **720 pairs** from Storefront and Transit. The **360 Helpdesk pairs** were held out for evaluation across six index changes. Each method selected 90 pairs. Recall and precision describe that selection. Average precision and ROC AUC use the full ranking.

| Ranking method | Caught | Recall | Precision | Avg. precision | ROC AUC |
| --- | ---: | ---: | ---: | ---: | ---: |
| **Random forest** | **90/103** | **87.4%** | **100%** | 0.9980 | 0.9994 |
| XGBoost | 89/103 | 86.4% | 98.9% | 0.9975 | 0.9992 |
| PyTorch MLP | 89/103 | 86.4% | 98.9% | 0.9982 | 0.9994 |
| Estimated cost ratio | 84/103 | 81.6% | 93.3% | 0.9754 | 0.9918 |

All 90 pairs selected by the forest were regressions, which explains the 100% precision. It missed 13 others. The generated workloads reuse query patterns and measurements, so validate the ranking on your own workload before relying on it.

[Evaluation report](planshift_accounts/artifacts/report.json) · [Held-out pairs](planshift_accounts/artifacts/holdout.json) · [Feature extraction](planshift_accounts/ml/engine.py) · [Training code](planshift_accounts/ml/train.py)

## Run locally

Use Python 3.12, Docker Desktop with Linux containers and PowerShell. FastAPI serves the prebuilt React interface. Docker Compose runs PostgreSQL 17. You only need Node.js if you change the frontend.

### 1. Set up the project

If you already have a checkout, open PowerShell in its root directory and skip the first two commands.

```powershell
git clone https://github.com/vikramsp08/PlanShift-AI.git
Set-Location PlanShift-AI
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

### 2. Start PostgreSQL

Keep your existing password if you reuse a Docker volume. On a fresh install, the following creates a local password only if `.env` is missing.

```powershell
if (-not (Test-Path .env)) {
    "POSTGRES_PASSWORD=$([guid]::NewGuid().ToString('N'))" | Set-Content -Encoding ascii .env
}
docker compose up -d
docker compose exec -T db pg_isready -U planshift -d planshift
```

Wait for PostgreSQL to report that it is accepting connections. The database and role are both `planshift`. The local connection uses `127.0.0.1:5433`.

### 3. Seed the demo table and start the app

The [seed script](planshift_accounts/seed_cloud.sql) creates 100,000 demo students only if `public.demo_students` is absent. It leaves existing rows untouched.

```powershell
Get-Content -Raw .\planshift_accounts\seed_cloud.sql | docker compose exec -T db psql -v ON_ERROR_STOP=1 -U planshift -d planshift
.\.venv\Scripts\python.exe -m planshift_accounts
```

Open [the local dashboard](http://127.0.0.1:8003/studio) and choose **Create account**. Local signup needs no invite code. After a benchmark, sign out and back in to check that your history persists.

For later sessions, run `docker compose up -d` and the Python launch command above. Stop the app with Ctrl+C and the database with `docker compose stop`.

## Development

| Component | Implementation |
| --- | --- |
| React dashboard | [Benchmark, Plan lab, evaluation and recommendations](planshift_accounts/frontend/src/) |
| FastAPI | [Routes](planshift_accounts/api.py), [authentication](planshift_accounts/auth.py) and [plan scoring](planshift_accounts/scoring.py) |
| PostgreSQL and psycopg 3 | [Benchmark protocol](planshift_accounts/experiment.py), [schema](planshift_accounts/schema.sql) and [storage](planshift_accounts/storage.py) |
| Machine learning | [Workload generation](planshift_accounts/ml/benchmark.py) and [scikit-learn training](planshift_accounts/ml/train.py) |
| Deployment | [Render Blueprint](render.yaml) and [Neon setup](HOSTING.md) |

Run the Python tests from the project root with `PLANSHIFT_CLOUD` unset.

```powershell
.\.venv\Scripts\python.exe -B -m unittest discover -s planshift_accounts/tests -v
```

The model, benchmark and cloud configuration suites contain 22 tests that run without a database. Seven account integration tests skip unless you provide a disposable database. Install `httpx` and set `PLANSHIFT_TEST_DSN` to an **empty test database** named `planshift_test_*`. The fixture creates tables. Never use your working or hosted database.

For frontend changes, use Node.js 22.12 or later.

```powershell
Set-Location .\planshift_accounts\frontend
npm ci
node test.mjs
node test-advice.mjs
npm run build
```

The build updates `planshift_accounts/PlanShift.html`. The GitHub Pages demo under `docs/` is a separate snapshot. See the [Accounts guide](planshift_accounts/README.md) for model training, troubleshooting and optional history import.

## Hosting and data handling

The [hosted workspace](https://planshift-ai.onrender.com/studio) runs FastAPI on Render with Neon PostgreSQL. New accounts require an invite. Follow the [hosting guide](HOSTING.md) to deploy your own instance. The older `backend.main` prototype uses shared endpoints and should stay offline.

Use sample SQL and anonymized plans. The hosted Plan lab sends JSON plans to the server. Manual entries store SQL as text, and the benchmark runs only fixed queries. Database operators can inspect stored records. Keep passwords, invite codes, connection strings and `.env` out of Git.
