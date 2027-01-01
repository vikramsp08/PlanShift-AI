# PlanShift Accounts

The FastAPI app provides sign-in, per-user benchmark history, manual timing entry and an optional import from the older shared history. For the online edition, see the [hosting guide](../HOSTING.md).

## Windows par shuru karo

1. Pehli baar setup kar rahe ho toh [local setup guide](../README.md#run-locally) follow karo. Is repository mein app aur React build dono included hain.
2. Agli baar Docker Desktop start karo aur project root mein PowerShell kholo. Agar `planshift=#` dikh raha hai toh `\q` se PostgreSQL console se bahar aao.
3. Ye commands chalao.

```powershell
docker compose up -d
.\.venv\Scripts\python.exe -m planshift_accounts
```

[Local dashboard](http://127.0.0.1:8003/studio) par **Create account** choose karo. Username ke liye 3–24 letters, numbers ya underscores aur password ke liye 12–128 characters use karo. Local signup ke liye invite code ki zarurat nahi hai. Demo mein email recovery nahi hai.

**Run benchmark** se pehla result save karo. Manual timing entry ke liye sample SQL use karo. App SQL text store karta hai, usse execute nahi karta.

## Optional import from the original local database

Sirf apni original, single-user database par ye step karo. Koi public import URL nahi hai. Pehle account bana lo. Naye PowerShell terminal mein PlanShift root se chalao.

```powershell
.\.venv\Scripts\python.exe -m planshift_accounts import-history
```

Ya Import_History.cmd double-click karo. Apna naya username aur password terminal mein enter karo. Password screen par dikhai nahi dega. Target account aur count dekh lo. Sahi hone par YES likho. Dashboard refresh karo.

Each original record can be copied into one account once. The app copies every unclaimed row from public.query_performance, including plans and timestamps. Choose the destination carefully. Repeating the import skips previously copied rows. Originals stay available to the original app and the database operator. The new app assigns its own row IDs.

## Verify with two accounts

1. Run a benchmark in account A. Save the JSON if you want a local copy. Query history displays the most recent 100 rows and the summary counts all rows for the signed-in account.
2. Choose **Sign out**. Create a different account B. Its history starts empty. For simultaneous testing use a different browser profile or an incognito window.
3. Sign back into A. Its history should return. Demo study and Demo queries use shared generated examples. Plan lab compares estimated JSON plans without executing user SQL.
4. The open-in-browser PlanShift.html file is the offline sample only. Use port 8003 to sign in and run the database benchmark.

## Trouble during startup

- **No module named planshift_accounts** — open the directory containing backend, .venv and planshift_accounts side by side. Ensure extraction did not create an extra parent folder.
- **Database unavailable** — start Docker Desktop, then run `docker compose up -d` from PlanShift. Check `docker ps` for planshift_db and retry.
- **Port in use** — check [health](http://127.0.0.1:8003/health) and reuse the running Accounts window. Stop the existing process with Ctrl+C in its terminal before starting another one.
- Use http://127.0.0.1:8003 consistently in the same browser. Browsers store localhost and 127.0.0.1 cookies separately.

## Project structure

The local app uses Python 3.12 with FastAPI, Pydantic 2, Uvicorn, psycopg 3, python-dotenv and the existing backend.database.get_connection function returning a psycopg connection with dictionary rows. Use the existing PostgreSQL database, demo_students sample data and permission to create a schema and temporary tables. The prebuilt interface needs no Node installation.

| File | Purpose |
| --- | --- |
| schema.sql | Creates users, sessions and history under ps_accounts |
| auth.py | Username rules, password hashing, login, session validation and logout |
| api.py | Separate FastAPI app. All private lookups include the current user ID |
| storage.py | Database setup and terminal-only import |
| experiment.py | Comparison using temporary copies, one warm-up and five timed runs per layout |
| ml/engine.py | Random forest ranking from estimates before timing |
| frontend/src/Account.jsx | Signup, login, sign-out, personal totals and manual timing form |
| frontend/src/Studio.jsx | Benchmark controls, trial details, user history and export |

The app reuses only the database connection from the original backend. It exposes its own authenticated /queries, /analysis and /api/studio routes. The backend derives ownership from the session. A submitted owner ID is rejected. Each login issues a random HttpOnly, SameSite=Strict session cookie. The database stores a digest of the token. The UI also sends an in-memory session key to bind requests to the active tab's session. Sessions expire after 12 hours or on logout. Passwords use a random salt and scrypt with N=32768, r=8 and p=3. The single-process local login throttle resets at restart.

### Interpreting a run

PlanShift scores the estimated plans before measuring execution time. It compares the median runtime with and without an email index. A regression takes at least twice as long and adds at least one millisecond. Each user can review their own runs and export the evidence.

Scores help rank tests. They do not predict a precise runtime. The included evaluation uses generated PostgreSQL workloads with 720 training and 360 held-out comparisons. Live runs do not retrain the model. The dashboard shows machine-specific measurements on temporary copies. The original email index is unchanged.

### Local scope

Keep the local server on loopback. The [hosted workspace](../HOSTING.md) uses a separate database and runs behind managed HTTPS. Neither mode provides email recovery or a distributed rate limiter. Anybody with operator access to the database or the local project credentials can read the data. Stop older shared endpoints before letting others use the app. Sign out on shared machines. Keep .env, .venv*, local credentials, exported queries and browser downloads out of Git.

### Testing and optional rebuild

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s planshift_accounts/tests
```

The 18 model and experiment tests and four cloud configuration tests run without a test database. Seven additional integration tests require httpx and PLANSHIFT_TEST_DSN pointing to a **fresh disposable** database with a name starting with planshift_test_. The integration fixture creates sample tables there. Never point it at your working database.

React source and the built page are included. For UI edits, use Node 22.12+ in planshift_accounts/frontend and run `npm ci`, `node test.mjs`, `node test-advice.mjs` and `npm run build`. To reproduce the forest, use a separate training environment with numpy 2.3.5 and scikit-learn 1.8.0, then run `python -m planshift_accounts.ml.train --out training-output` from the project root.

Design references include the OWASP cheat sheets on [password storage](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html), [session management](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html) and [request forgery prevention](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html).
