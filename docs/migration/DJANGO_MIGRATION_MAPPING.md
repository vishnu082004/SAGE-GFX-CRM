# Express to Django migration map

This map inventories the legacy backend source under `legacy_backup/backend` and identifies the Django owner. An equivalent file is not evidence that behavior has already reached parity; endpoint and test status are tracked in `FEATURE_MIGRATION_CHECKLIST.md`.

## Runtime, database and Prisma

| Express/Prisma source | Django equivalent | State |
|---|---|---|
| `src/app.js` | `backend/config/settings.py`, `backend/config/urls.py`, `backend/apps/common/middleware.py` | Core routing/middleware exists; feature routers are being migrated |
| `src/config/env.js` | `backend/config/settings.py` | Environment loading exists; original DB credential is not yet configured |
| `src/config/database.js` | `backend/config/settings.py`, `backend/apps/common/models.py` | MySQL config and 19 unmanaged mappings exist; live schema not verified |
| `src/constants/departments.js` | `backend/apps/departments/services.py`, `backend/apps/content/` | Canonical department set is in department service; content permission helper pending |
| `prisma/schema.prisma` | `backend/apps/common/models.py` | All 19 table mappings registered unmanaged; validate columns/constraints against live MySQL |
| `prisma/migrations/20260915121818_phase2_initial_schema/migration.sql` | `backend/apps/common/models.py` | Reference only; not replayed |
| `prisma/migrations/20260916101836_content_workflow/migration.sql` | `backend/apps/common/models.py`, `backend/apps/content/` | Reference only; not replayed |
| `prisma/migrations/20260916120652_notifications_dedupe/migration.sql` | `backend/apps/common/models.py`, `backend/apps/notifications/` | Reference only; not replayed |
| `prisma/migrations/20260916122451_activity_logs_append_only/migration.sql` | `backend/apps/common/models.py`, `backend/apps/activity/` | Reference only; not replayed |
| `prisma/migrations/20260916150000_search_indexes/migration.sql` | `backend/apps/common/models.py`, `backend/apps/search/` | Reference only; not replayed |
| `prisma/migrations/20261113120000_content_department/migration.sql` | `backend/apps/common/models.py`, `backend/apps/content/` | Reference only; not replayed |
| `prisma/migrations/20261120120000_employee_invitation_tokens/migration.sql` | `backend/apps/common/models.py`, `backend/apps/users/`, `backend/apps/authentication/` | Reference only; not replayed |
| `prisma/migrations/20261123120000_canonical_departments/migration.sql` | `backend/apps/departments/` | Reference only; not replayed |
| `prisma/migrations/20261125120000_content_sheet_client_name/migration.sql` | `backend/apps/common/models.py`, `backend/apps/content/` | Reference only; backup predates this migration |
| `prisma/migrations/migration_lock.toml` | No runtime equivalent | Prisma provider metadata |
| `prisma/seed.js` | No runtime equivalent | Must not be run during migration; contains data creation behavior |
| `backups/sage_crm_before_20261125120000_content_sheet_client_name_20261125T092156Z.sql` | `DATABASE_ANALYSIS.md` | Dated backup reference; predates latest content schema migration |

## Routes and controllers

| Express source | Django target | Current status |
|---|---|---|
| `src/routes/index.js` | `backend/config/urls.py`, `backend/apps/common/urls.py` | Health/auth/clients/departments mounted; other routes pending |
| `src/routes/auth.routes.js`, `src/controllers/auth.controller.js` | `backend/apps/authentication/urls.py`, `views.py` | Login/logout/me/admin-check implemented; credential setup pending parity |
| `src/routes/department.routes.js`, `src/controllers/department.controller.js` | `backend/apps/departments/urls.py`, `views.py` | List/detail/create/update endpoints implemented |
| `src/routes/client.routes.js`, `src/controllers/client.controller.js` | `backend/apps/clients/urls.py`, `views.py` | List/options/detail/overview/create/update/status/delete endpoints implemented; DB-backed behavior unverified |
| `src/routes/user.routes.js`, `src/controllers/user.controller.js` | `backend/apps/users/urls.py`, `views.py` | List/roles/options/detail/invite/update/status/reset routes implemented; credential setup is in auth app |
| `src/routes/project.routes.js`, `src/controllers/project.controller.js` | `backend/apps/projects/urls.py`, `views.py` | List/options/detail/overview/create/update/members/delete routes implemented; live DB parity pending |
| `src/routes/task.routes.js`, `src/controllers/task.controller.js` | `backend/apps/tasks/urls.py`, `views.py` | List/detail/comments/history/create/update/status/priority/assignment/delete endpoints mounted; live DB parity pending |
| `src/routes/attendance.routes.js` | `backend/apps/attendance/urls.py`, `views.py` | Own-day/month, daily/monthly admin summaries, user month, sessions, and correction endpoints mounted; live DB parity pending |
| `src/routes/dashboard.routes.js` | `backend/apps/dashboard/urls.py`, `views.py` | Caller dashboard and admin-only organization dashboard mounted; live DB parity pending |
| `src/routes/content.routes.js` | `backend/apps/content/` | Pending |
| `src/routes/notification.routes.js` | `backend/apps/notifications/urls.py`, `views.py` | User-scoped list/count/read/unread endpoints implemented; automatic sweeper pending |
| `src/routes/communication.routes.js` | `backend/apps/communications/urls.py`, `views.py` | List/create/detail/update endpoints mounted with request validation and login requirement; DB-backed parity pending |
| `src/routes/activity.routes.js` | `backend/apps/activity/urls.py`, `views.py` | Admin-only list/options/detail endpoints implemented; DB verification pending |
| `src/routes/report.routes.js` | `backend/apps/reports/` | Pending |
| `src/routes/search.routes.js` | `backend/apps/search/urls.py`, `views.py` | Authenticated cross-entity search route implemented with admin-only employee results; DB parity pending |

## Services

| Express source | Django target | Current status |
|---|---|---|
| `src/services/auth.service.js` | `backend/apps/authentication/services.py` | Initial login/token/session adapter exists; remaining credential setup and parity work pending |
| `src/services/activity.service.js` | `backend/apps/activity/services.py` plus domain audit writes | Read/search/options/filters and domain audit writes implemented; append-only trigger safety and live DB parity pending |
| `src/services/department.service.js` | `backend/apps/departments/services.py` | List, detail, create, update ported; DB behavior unverified |
| `src/services/client.service.js` | `backend/apps/clients/services.py` | CRUD/list/options/overview and visibility rules ported; DB behavior unverified |
| `src/services/user.service.js` | `backend/apps/users/services.py` | Employee query/invite/update/status/reset and single-use setup behavior implemented; live DB parity pending |
| `src/services/project.service.js` | `backend/apps/projects/services.py` | Project CRUD/member sync/scopes/list/options implemented; live DB parity pending |
| `src/services/task.service.js` | `backend/apps/tasks/services.py` | Scoped reads, task mutations, comments/history, employee status/edit restrictions ported; notifications/production parity and live DB checks pending |
| `src/services/production.service.js` | `backend/apps/tasks/` | Production workflow automation pending |
| `src/services/attendance.service.js` | `backend/apps/attendance/services.py` | Calendar summaries, overlap union, stale session closure, admin correction implemented; live DB parity pending |
| `src/services/dashboard.service.js`, `src/services/adminDashboard.service.js` | `backend/apps/dashboard/services.py` | Assigned work, date buckets, organization KPIs, dept/employee workload and activity implemented; live DB parity pending |
| `src/services/content.service.js`, `src/services/contentWorkspace.service.js` | `backend/apps/content/` | Pending |
| `src/services/notification.service.js` | `backend/apps/notifications/services.py` | Read/filter/pagination/mark-read behavior ported; event creation and deduplicated deadline sweeper pending |
| `src/services/communication.service.js` | `backend/apps/communications/services.py` | Client/project/content reference checks, scoped visibility, author/admin editing and follow-up filters ported; DB parity pending |
| `src/services/report.service.js`, `src/services/reportExport.service.js` | `backend/apps/reports/` | Pending |
| `src/services/search.service.js` | `backend/apps/search/services.py` | Scoped client/project/task/communication/content search and rank/more behavior ported; DB parity pending |

## Validation, middleware and utilities

| Express source | Django target | Current status |
|---|---|---|
| `src/validators/auth.validator.js` | `backend/apps/authentication/serializers.py` | Initial auth request validation exists |
| `src/validators/department.validator.js` | `backend/apps/departments/serializers.py` | Ported serializer contracts |
| `src/validators/client.validator.js` | `backend/apps/clients/serializers.py` | Ported serializer contracts |
| `src/validators/user.validator.js` | `backend/apps/users/serializers.py` | Existing serializers; view/service parity pending |
| `src/validators/project.validator.js` | `backend/apps/projects/serializers.py` | Existing serializers; view/service parity pending |
| `src/validators/task.validator.js` | `backend/apps/tasks/serializers.py` | Existing serializers; view/service parity pending |
| `src/validators/common.js` | `backend/apps/common/serializers.py` | Shared fields and paging serializers exist |
| `src/middleware/auth.js` | `backend/apps/authentication/authentication.py`, `permissions.py` | JWT authentication and admin permission exist |
| `src/middleware/validate.js` | DRF serializers and request parsing | Replaced by DRF validation |
| `src/middleware/errorHandler.js` | `backend/apps/common/exceptions.py` | JSON error envelope exists; parity review pending |
| `src/utils/ApiError.js`, `src/utils/asyncHandler.js` | DRF exceptions and API views | Framework equivalent |
| `src/utils/response.js` | `backend/apps/common/` response envelope pattern | Envelope exists; helpers remain to consolidate |
| `src/utils/pagination.js` | `backend/apps/common/serializers.py`, domain query services | Shared validation exists; endpoint-by-endpoint parity pending |
| `src/utils/scopes.js`, `src/utils/access.js` | Domain services and `backend/apps/authentication/permissions.py` | Client scope/admin check ported; project/task scopes pending |
| `src/utils/requestContext.js` | Django request and middleware | Pending audit/IP parity |
| `src/utils/dates.js` | `backend/config/settings.py` and domain services | Business timezone configured; individual date rules pending |
| `src/utils/codes.js` | Domain services | Client code generation ported; remaining code generators pending |
| `src/utils/workDefinitions.js`, `src/utils/productionDeadline.js` | `backend/apps/tasks/`, `backend/apps/content/` | Pending |

## Integrations and assets

| Express source | Django target | Current status |
|---|---|---|
| `src/integrations/googleSheets/contentSheetClient.js` | `backend/apps/content/integrations/google_sheets.py` (to add) | Pending; credentials and live integration config must be supplied/verified |
| `src/assets/sage-gfx-logo-dark.png` | Existing React brand asset under `frontend/src/assets/brand/` | Frontend retained |

## Legacy behavioral tests and test support

These files remain executable references. Equivalent Django suites are planned under the corresponding `backend/apps/*/tests/` packages; only the model-registration and unauthenticated-route tests have been added so far, in addition to the pre-existing foundation/serializer tests.

| Legacy test source | Django test owner |
|---|---|
| `tests/auth.test.js`, `tests/loginRateLimit.test.js` | `backend/apps/authentication/tests/` |
| `tests/employeeManagement.test.js`, `tests/team.test.js` | `backend/apps/users/tests/`, `backend/apps/departments/tests/` |
| `tests/work.test.js`, `tests/production.test.js`, `tests/productionDeadline.test.js` | `backend/apps/projects/tests/`, `backend/apps/tasks/tests/` |
| `tests/attendance.test.js` | `backend/apps/attendance/tests/` |
| `tests/dashboard.test.js` | `backend/apps/dashboard/tests/` |
| `tests/content.test.js`, `tests/contentWorkspace.test.js`, `tests/contentSheetResponse.test.js`, `tests/contentReliability.test.js`, `tests/contentDemoSeed.test.js`, `tests/contentCache.test.js` | `backend/apps/content/tests/` |
| `tests/notifications.test.js` | `backend/apps/notifications/tests/` |
| `tests/communications.test.js` | `backend/apps/communications/tests/` |
| `tests/activity.test.js` | `backend/apps/activity/tests/` |
| `tests/reports.test.js` | `backend/apps/reports/tests/` |
| `tests/search.test.js` | `backend/apps/search/tests/` |
| `tests/security.test.js`, `tests/databaseUnavailable.test.js` | `backend/apps/common/tests/` |
| `tests/support/backendProcess.js` | Django test client/isolated test settings |
| `tests/support/appsScriptEmulator.js` | `backend/apps/content/tests/` mocked Apps Script adapter |
| `tests/support/purgeActivity.js` | Django test transaction fixtures only; never run on `sage_crm` |
| `tests/support/uiUsers.js` | Isolated Django fixtures only; never create users in `sage_crm` |

## Environment and test references

| Source | Django target | Current status |
|---|---|---|
| Legacy `.env` / `src/config/env.js` | `backend/.env` / `backend/config/settings.py` | DB URL intentionally remains unset because saved MySQL login was rejected; user said corrected credentials will be provided |
| `legacy_backup/backend/tests/*.test.js` | `backend/apps/*/tests/` | Existing Django foundation tests pass; feature parity suites remain to be added per module |

No original React component, styling, or branding files have been changed for the migration.
