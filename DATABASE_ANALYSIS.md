# Database Analysis

## Identified database

The application uses **MySQL**, not MongoDB or PostgreSQL. The legacy Prisma datasource is `provider = "mysql"`, and its connection URL is `DATABASE_URL`. The schema maps snake_case MySQL tables and columns explicitly. Migrations are under `legacy_backup/backend/prisma/migrations/`.

### Live schema inspection status

A print-only `prisma db pull --print` introspection was attempted against the configured local MySQL target `sage_crm`. It failed with MySQL authentication error `P1000` (the configured credentials are rejected). No database writes or migrations were run.

The available SQL backup, `legacy_backup/backend/backups/sage_crm_before_20261125120000_content_sheet_client_name_20261125T092156Z.sql`, contains schema DDL and a recorded migration list through `20261123120000_canonical_departments`. Its `content` table has no `client_name` column. The retained Prisma schema and migration `20261125120000_content_sheet_client_name` add that nullable column. Because this snapshot predates that migration, it does **not** prove whether the current live database has the column. Current table counts and live schema drift remain unknown.

## Tables and domain model

Prisma models map to the following existing tables (confirm each mapping in `legacy_backup/backend/prisma/schema.prisma`):

| Domain | Tables |
|---|---|
| Identity/access | `roles`, `departments`, `users`, `account_credential_tokens` |
| Attendance | `attendance` |
| Clients/catalog | `clients`, `services`, `client_services` |
| Projects | `projects`, `project_members` |
| Tasks/workflow | `tasks`, `task_comments`, `task_history`, `revisions` |
| Content | `content`, `content_history` |
| Collaboration/audit | `communications`, `notifications`, `activity_logs` |

Enums include user/session/client/project/task/content/approval/revision/communication/notification states and credential token purpose. MySQL represents enum definitions in schema; Django fields must preserve accepted values, lengths, nullability, defaults and existing column names.

## Relationships and preservation constraints

The schema explicitly uses restrictive deletes for core client/project/department/service/role relationships; `SET NULL` for optional actor/assignment relationships; and cascades only for dependent joins/comments/history/notifications as declared. Activity logs use a polymorphic entity type/id without an FK to the described business row. IDs are integer auto-increment keys. Unique keys and indexes support identity, memberships, deduplication, filtering and list ordering.

The Google Sheet is an external source for content rows. MySQL `content` is a mirror/cache, with unique `sheet_row_id`; treat the Apps Script and sheet as a separate data system and do not assume Django migrations can replace it.

## Safe Django integration strategy

1. Keep the configured production DB untouched. Obtain a separately provisioned MySQL development clone (name it with `dev`, `development`, `migration`, or `test`) and verify its provenance and backup. The Django settings reject other database names by default.
2. Model existing tables with explicit `db_table`, `db_column`, field lengths/nullability, indexes, unique constraints, FK `db_constraint`/`on_delete` behavior, and `managed = False` during initial parity work. This prevents Django from claiming ownership or creating a parallel schema.
3. Use Django ORM reads and narrowly scoped writes only against the development clone while parity is being validated. Keep existing IDs and bcrypt hashes intact.
4. Generate Django model declarations from the inspected Prisma schema and compare them against `SHOW CREATE TABLE` from the clone. Prisma schema alone does not prove the live production schema matches.
5. Any future schema delta requires a separately reviewed migration script, backup/restore test, row counts and key checks before/after, and explicit approval. Never run schema changes automatically at application startup.

The existing `backend/apps/authentication/models.py` declarations are provisional mappings for the identity/session tables checked against the retained Prisma schema and the pre-migration backup DDL. They are unmanaged and must not be treated as verified against the live database until current DDL is obtained.

## Known unknowns

Live MySQL version, SQL modes, collation, actual schema drift, table sizes, triggers, routines, grants, backup recency, and production connection identity are not verified. Do not report data preservation as proven until current DDL or read-only access is provided, a development clone is compared, and the migration is exercised against it.
