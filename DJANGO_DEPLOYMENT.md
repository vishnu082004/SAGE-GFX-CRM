# Django Migration Deployment Plan

## Current deployment posture

The Express API remains the live/default service. The React proxy continues to target Express unless `VITE_API_TARGET` is explicitly set. Django has partial endpoint coverage and is not ready for production cutover. Keep `legacy_backup/backend` intact as the rollback source.

## Safe staging setup

1. Provision a MySQL development/staging clone from a verified backup. Do not point Django at production. The DB name must contain `dev`, `development`, `migration`, or `test`.
2. Compare the clone's `SHOW CREATE TABLE` output with the retained Prisma schema and migration history. Resolve schema drift before testing.
3. Configure `backend/.env` with the clone URL, a strong `JWT_SECRET` compatible with the existing Express tokens, a separate `DJANGO_SECRET_KEY`, explicit allowed hosts, and the React origin. Keep secrets out of source control.
4. Install Python requirements, run `manage.py check`, then run Django behind a local reverse proxy on a staging hostname. Set `VITE_API_TARGET` only in a local/staging frontend environment.
5. Complete API, role, workflow, external Google Sheets, report/export, and data-integrity parity tests. Verify database backup restore and rollback to Express.

## Production readiness requirements

Before any production traffic switch, require a reviewed migration checklist with all routes/features tested, an approved operational backup/restore plan, load and security review, WSGI deployment configuration, HTTPS termination, correct `ALLOWED_HOSTS`, exact CORS origins, secret storage, log/monitoring setup, background worker parity, and a tested proxy rollback. Do not run `migrate`, `flush`, `makemigrations`, or seed commands against the legacy production database as part of deployment.

## Rollback

The React frontend uses the same `/api` paths. Rollback is to unset `VITE_API_TARGET` (returning Vite to the Express default) or restore the production reverse proxy upstream to Express. Preserve the legacy Node source, Prisma schema/migrations, and database backup until the Django release has passed the agreed observation period.
