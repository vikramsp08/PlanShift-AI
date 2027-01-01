# Optional hosted workspace

The public demo under docs/ works independently of this service. The hosted workspace adds accounts, saved history and real PostgreSQL benchmarks on a separate set of generated students. Keep the local app and its existing .env as they are.

## Deploy a small invite-only demo

1. Create a fresh, empty PostgreSQL project in Neon, ideally in the same region as the Render service. The blueprint requests Singapore. Use the direct connection with pooling switched off. Copy the connection URL only into the hosting provider's secret field. Keep the URL, passwords, and invite code out of Git, screenshots, logs and chat.
2. In Render, use New Blueprint with this repository and main branch. Review render.yaml and verify the plan and any charges in the provider dashboard before proceeding. Set DATABASE_URL to the direct Neon URL. The blueprint requests a generated PLANSHIFT_INVITE_CODE. Use the default onrender.com hostname. The app rejects missing configuration and checks the database certificate.
3. Confirm the service is running at /health and open /studio. For the first signup, get the generated invite code privately from your Render environment. Use a unique password and a demo username. The shared invite is required only when creating accounts. Rotate it if shared inadvertently. Rotation leaves existing accounts intact.
4. Benchmark student 50000 both ways. Refresh and sign in again to check history. Users of the local database need new hosted accounts. The service seeds 100,000 artificial students if the table is absent. No data or credentials are transferred from the laptop.
5. For access without a login, share the [public demo](https://vikramsp08.github.io/PlanShift-AI/). It does not need a running backend.

## Troubleshoot a certificate error on Render

If the build succeeds but the startup log says `SSL error: certificate verify failed` for the Neon connection, open **Environment** for the Render web service. Set `SSL_CERT_FILE` to `/etc/ssl/certs/ca-certificates.crt` and choose **Save, rebuild, and deploy**. This was the setting used for the hosted demo. Keep `sslmode=verify-full` and `sslrootcert=system` in [cloud.py](planshift_accounts/cloud.py).

After deployment, open `/health` and check for `{"status":"healthy","edition":"accounts"}`. Sign in at `/studio` and run a benchmark to verify database access.

## Scope

Use sample SQL and anonymized plans. The hosted Plan lab sends the plans to the service and the manual timing form stores submitted SQL text. No user-submitted SQL is executed. Database operators can read stored data. Do not enable the old backend.main server. The hosted settings assume a single Render instance behind managed HTTPS. The login throttle is in memory and can be shared by requests behind a proxy. Free services can sleep and cold starts can take time. Validate on the actual providers before sharing.

## Local checks

Run from the repository root with the project virtual environment active. Leave PLANSHIFT_CLOUD unset locally.

    python -B -m unittest discover -s planshift_accounts/tests -v

For integration tests, install httpx and set PLANSHIFT_TEST_DSN only for an empty disposable planshift_test_* database. Never point tests at the hosted workspace. The React build in planshift_accounts/PlanShift.html is included. Rebuild from its frontend/ directory with npm ci and npm run build after changing source. The GitHub Pages demo remains a separate snapshot.

- [Render FastAPI deployment](https://render.com/docs/deploy-fastapi)
- [Blueprint settings](https://render.com/docs/blueprint-spec)
- [Neon connections](https://neon.com/docs/connect/connect-securely)
