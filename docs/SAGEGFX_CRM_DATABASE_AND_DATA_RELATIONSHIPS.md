# Database and data relationships

## Source of truth

The Django compatibility layer is in `backend/apps/common/models.py` and migrations. Existing MySQL tables are preserved. `legacy_backup/backend/prisma/schema.prisma` and migrations are historical schema references, not the active Django router. No live database snapshot is reproduced here; row counts and sample private records are intentionally not invented.

## Core relationships

```mermaid
erDiagram
  ROLE ||--o{ USER : assigns
  DEPARTMENT ||--o{ USER : groups
  DEPARTMENT ||--o{ PROJECT : owns
  CLIENT ||--o{ PROJECT : has
  PROJECT }o--o{ USER : members
  PROJECT ||--o{ TASK : contains
  USER ||--o{ TASK : assigned
  CLIENT ||--o{ TASK : associated
  USER ||--o{ ATTENDANCE : records
  USER ||--o{ NOTIFICATION : receives
  USER ||--o{ ACTIVITY_LOG : performs
  CLIENT ||--o{ COMMUNICATION : relates
  PROJECT ||--o{ COMMUNICATION : relates
  LEAD ||--o{ LEAD_PROPOSAL : has
  CONTENT ||--o{ CONTENT_APPROVAL : tracks
  CONTENT ||--o{ CONTENT_REVISION : tracks
```

The ER diagram is a high-level relationship map; exact nullability and legacy table names are defined in model/migration source.

## Entity families and important fields

| Entity | Source fields/relations (summary) | Data behavior |
|---|---|---|
| User | employee code, name, username/email, mobile, designation, image, joining date, status, role, department | Persistent MySQL user; login links attendance |
| Role / Department | name and department metadata | Canonical department names include SEO, SMM, Web Development, Videography, Video Editing |
| Client | company/contact data, status, service associations and notes | API-backed; related projects/tasks/comms/history derived from relations |
| Project | client, department, members/manager, dates, status/priority, milestones | progress uses related work values returned by backend |
| Task | project/client/department/assignee, status/priority/due date, comments/history | overdue and summary metrics derived from dates/status |
| Lead / Proposal | lead contact/source/stage/value/follow-up/owner/department; proposal title/amount/status/channel/notes/sent marker | Django migration 0011 adds persisted records; sending remains external handoff |
| Attendance | user, login/logout, work date, session status, duration, notes | login/logout and administrative correction persist; summaries aggregate intervals |
| Content/approval/revision | sheet row id, calendar metadata, client/department, approval response/history, revision submission | CRM master calendar persisted in DB; department workspaces proxied to Apps Script |
| Communication | client/project/content associations, type, subject/summary, actor and timestamp | persisted API records |
| Notification | user, category/title/read state/related entity/timestamp | backend-created and user-scoped |
| ActivityLog | nullable actor, action/entity, description, IP, timestamp | backend audit event stream; read-only to browser |

## Calculated vs stored values

Stored records include CRUD data, attendance login/logout timestamps and durations, proposal status/sent marker, notification read state, and audit events. Derived values include dashboard totals, task overdue flags, project progress, attendance summaries/trends, performance aggregations, department relation counts, unread count, and report totals. Formula implementation should be confirmed in the corresponding `backend/apps/*/services.py`; values depend on current persisted rows and filters.

## External data

`google-apps-script/content-calendar/` operates Google Sheets workspaces; Django's `apps.content.google_sheets.call_apps_script` is the external HTTP adapter. Spreadsheet row shape is not equivalent to every Django content field. Apps Script URL and shared secret are environment configuration, not committed app source. Google Sheet connectivity cannot be inferred from constants alone.
