# Node.js to Django Migration Plan

## Guardrails

- Keep the current Express backend and Prisma schema/migrations available as rollback and behavioral references.
- No production DB writes, schema migration, deletion, seed, or cutover during development.
- Keep React UI/source unchanged; modify only API target/configuration after Django compatibility is demonstrated.
- Do not introduce CRM modules absent from the existing product.
- Track each endpoint and feature against original tests and captured response behavior.

## Phases

1. **Analyze:** inventory React, Express, Prisma/MySQL, Apps Script, docs, tests and security. (Complete for repository source inventory; live DB remains uninspected.)
2. **Document:** maintain project, API, DB, migration, and feature documents. (Created; route details flagged where multiline workflow needs line-by-line contract extraction.)
3. **Map APIs:** enumerate all concrete routes, roles, payloads, envelopes, side effects, filtering, exports, and tests. No frontend switch until mapping is complete.
4. **Protect data:** provision/verify isolated MySQL clone and backup/restore. Inspect its schema and compare with Prisma. Requires operator-provided environment; never point experimental writes at production.
5. **Create Django foundation:** Python/Django/DRF project, environment settings, MySQL connector, health endpoint, security/CORS, API envelope, pagination, exception normalization, logging. Do not run migrations against existing DB.
6. **Migrate domain services:** map exact tables using unmanaged models; migrate shared permissions and services, then CRUD features in dependency order: auth/users/departments, clients/services, projects, tasks/comments/history/revisions, attendance, content/Apps Script, communications, notifications, activity, dashboard/search/reports.
7. **Preserve frontend contract:** keep `/api` and wire response behavior; use Vite proxy to Django only in a test environment.
8. **Authentication:** verify bcryptjs hash compatibility using Django's bcrypt verifier; preserve token claims/lifetime and bearer behavior or document compatible transition; test invites/password resets without rewriting existing hashes.
9. **Parity tests:** run equivalent scenarios against Express and Django on separate clones; compare responses, effects, role access, and exports. Existing tests are behavior reference; add Django parity tests.
10. **Integrity verification:** compare row counts, IDs, FK orphans, unique-key coverage, audit-history counts, and hashes/representative records before/after; test restore.
11. **Cutover preparation:** document deployment/env/reverse proxy/worker procedures and rollback. Cutover requires explicit review after evidence exists; keep Express rollback path.

## Current implementation state

The analysis documents, `backend/config` Django project, and `backend/apps` module layout are in place. The original Express API and Prisma files were moved to `legacy_backup/backend`. A read-only Prisma introspection attempt failed because MySQL rejected the configured credentials; the only available SQL dump predates the current `content.client_name` migration. The authentication model mappings therefore remain provisional. Django has MySQL URL configuration, security/CORS/cache middleware, common response handling, health, and initial login/logout/me/admin-check handlers. Other business endpoints are not migrated, React defaults to Express with `VITE_API_TARGET` available for staging, and no database writes or migrations have run.

Local checks completed: the Django system check passes; health, API 404, and validation routes return JSON envelopes while the database is unconfigured; Python bcrypt verifies `$2a$` hashes; JWT claims use the legacy issuer, HS256 algorithm, numeric user/session IDs, and configured expiry. These are unit-level compatibility checks only, not end-to-end tests against CRM data.
