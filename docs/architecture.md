# SAGE CRM — Architecture & Phase Plan
**Prepared for:** Sage GFX — Internal CRM Project
**Location (local):** `E:\6.SAGE CRM\Sage-Crm`
**Status:** Pre-development analysis (no code written yet)

---

## 1. Requirements Summary

SAGE CRM is an **internal-only** operations platform for a digital marketing agency, covering 8 departments (Web Dev, SEO, SMM, Graphic Design, Video/Reel Editing, Meta Ads, Google Ads, Other). Core object chain:

```
Client → Project → Task/Content → Department → Employee → Work → Review → Feedback → Revision → Approval → Completion
```

No client portal in this version — client-facing communication is logged manually by staff. Content Calendar is uniquely sourced from **Google Sheets via Apps Script**, proxied through the Node backend (frontend never touches Google credentials directly).

Key constraints carried through the whole design:
- MySQL only (via Prisma) — no Postgres/Mongo/Firebase/Supabase.
- Backend is the sole authority for permissions — frontend hiding is not security.
- The Content Sheet ID is shown read-only in the calendar grid; the CRM internal content ID remains backend-only, and the sheet ID is not a browser route.
- Production deadlines for design/video/reels are auto-derived: `final_deadline - 2 days`.
- Every "feature" must be full-stack (UI → API → validation → service → DB → response) before being marked done.

---

## 2. High-Level Architecture

```
┌─────────────────────────┐
│   React + Vite (SPA)    │
│  Router / Context / RHF │
└────────────┬─────────────┘
             │ REST (Axios, JWT bearer)
┌────────────▼─────────────┐
│  Express API (Node.js)   │
│  controllers/services/   │
│  repositories/validators │
└──────┬─────────────┬─────┘
       │             │
┌──────▼──────┐ ┌────▼────────────────┐
│ MySQL (Prisma)│ │ Google Apps Script  │
│ core business │ │ Web App (doGet/doPost)│
│ data           │ │  ↕ Google Sheets    │
└────────────────┘ └──────────────────────┘
```

**Why this shape:**
- The Node backend is a **gatekeeper** in front of Google Sheets — it holds the Apps Script Web App URL (and any shared secret) in env vars, never exposed to the browser.
- MySQL holds everything transactional/relational (users, clients, projects, tasks, attendance, notifications, activity, revision metadata that isn't sheet-native).
- Content Calendar rows themselves live in Sheets; the `content` table in MySQL stores a **thin mirror/cache row** keyed by the Google Sheet ID, so tasks/notifications/revisions can foreign-key against content without round-tripping to Sheets on every read.

---

## 3. MySQL Database Design (ER Overview)

### 3.1 Entity list (expanded from the 19 minimum tables)

| Table | Purpose |
|---|---|
| `users` | All logins (admin + employee) |
| `roles` | Role definitions (admin, employee — extensible) |
| `departments` | The 8 service departments |
| `employee_profiles` | Extended employee fields (designation, joining date, etc.) |
| `attendance` | Login/logout sessions, working duration |
| `clients` | Client master data |
| `services` | Catalog of the 8 services |
| `client_services` | M:N client ↔ services |
| `projects` | Client projects |
| `project_members` | M:N project ↔ employees |
| `tasks` | Core task/work items |
| `task_comments` | Notes/comments on tasks |
| `task_history` | Status/field change audit trail per task |
| `content` | Mirror of Google Sheet content rows (keyed by Google Sheet ID) |
| `content_history` | Content field/status change audit trail |
| `revisions` | Revision rounds (content or task-linked) |
| `communications` | Client communication log (WhatsApp/call/email/meeting/other) |
| `notifications` | In-app notification records |
| `activity_logs` | System-wide action audit trail |
| `reports_snapshots` | (optional) cached monthly report generations for export/history |

### 3.2 Key table schemas

```sql
-- USERS & ROLES ---------------------------------------------------
roles (
  id            INT PK AUTO_INCREMENT,
  name          VARCHAR(50) UNIQUE NOT NULL,      -- 'admin', 'employee'
  description   VARCHAR(255),
  created_at    DATETIME DEFAULT CURRENT_TIMESTAMP
)

users (
  id              INT PK AUTO_INCREMENT,
  employee_code   VARCHAR(20) UNIQUE,              -- human-friendly Employee ID
  name            VARCHAR(100) NOT NULL,
  username        VARCHAR(50) UNIQUE NOT NULL,
  email           VARCHAR(150) UNIQUE NOT NULL,
  mobile          VARCHAR(20),
  password_hash   VARCHAR(255) NOT NULL,
  role_id         INT NOT NULL REFERENCES roles(id),
  department_id   INT REFERENCES departments(id),
  designation     VARCHAR(100),
  profile_image   VARCHAR(255),
  joining_date    DATE,
  status          ENUM('active','inactive') DEFAULT 'active',
  created_at      DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_users_role (role_id),
  INDEX idx_users_department (department_id)
)

-- DEPARTMENTS & SERVICES -------------------------------------------
departments (
  id           INT PK AUTO_INCREMENT,
  name         VARCHAR(100) UNIQUE NOT NULL,   -- Web Dev, SEO, SMM, Graphic Design, Video/Reel, Meta Ads, Google Ads, Other
  description  VARCHAR(255)
)

services (
  id           INT PK AUTO_INCREMENT,
  name         VARCHAR(100) UNIQUE NOT NULL,
  department_id INT REFERENCES departments(id)
)

-- ATTENDANCE ---------------------------------------------------------
attendance (
  id              INT PK AUTO_INCREMENT,
  user_id         INT NOT NULL REFERENCES users(id),
  login_at        DATETIME NOT NULL,
  logout_at       DATETIME NULL,
  duration_minutes INT NULL,               -- computed on logout
  session_status  ENUM('open','closed','auto_closed') DEFAULT 'open',
  work_date       DATE NOT NULL,           -- for fast daily grouping
  created_at      DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_attendance_user_date (user_id, work_date)
)

-- CLIENTS -------------------------------------------------------------
clients (
  id              INT PK AUTO_INCREMENT,
  client_code     VARCHAR(20) UNIQUE,
  name            VARCHAR(150) NOT NULL,
  contact_person  VARCHAR(100),
  phone           VARCHAR(20),
  email           VARCHAR(150),
  status          ENUM('active','inactive','on_hold','completed') DEFAULT 'active',
  start_date      DATE,
  notes           TEXT,
  created_at      DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_clients_status (status)
)

client_services (
  client_id   INT REFERENCES clients(id),
  service_id  INT REFERENCES services(id),
  PRIMARY KEY (client_id, service_id)
)

client_assigned_employees (
  client_id   INT REFERENCES clients(id),
  user_id     INT REFERENCES users(id),
  PRIMARY KEY (client_id, user_id)
)

-- PROJECTS -------------------------------------------------------------
projects (
  id              INT PK AUTO_INCREMENT,
  project_code    VARCHAR(20) UNIQUE,
  client_id       INT NOT NULL REFERENCES clients(id),
  name            VARCHAR(150) NOT NULL,
  department_id   INT REFERENCES departments(id),
  start_date      DATE,
  end_date        DATE,
  priority        ENUM('low','medium','high','urgent') DEFAULT 'medium',
  status          ENUM('not_started','in_progress','pending_approval','revision_required','completed','on_hold','cancelled') DEFAULT 'not_started',
  description     TEXT,
  notes           TEXT,
  created_by      INT REFERENCES users(id),
  created_at      DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_projects_client (client_id),
  INDEX idx_projects_status (status)
)

project_members (
  project_id   INT REFERENCES projects(id),
  user_id      INT REFERENCES users(id),
  PRIMARY KEY (project_id, user_id)
)

-- TASKS -------------------------------------------------------------
tasks (
  id              INT PK AUTO_INCREMENT,
  task_code       VARCHAR(20) UNIQUE,
  title           VARCHAR(200) NOT NULL,
  client_id       INT REFERENCES clients(id),
  project_id      INT REFERENCES projects(id),
  department_id   INT REFERENCES departments(id),
  assignee_id     INT REFERENCES users(id),
  created_by      INT REFERENCES users(id),
  parent_task_id  INT NULL REFERENCES tasks(id),      -- for auto-generated production tasks
  content_id      INT NULL REFERENCES content(id),    -- link to content calendar item
  start_date      DATE,
  due_date        DATE,
  due_time        TIME,
  priority        ENUM('low','medium','high','urgent') DEFAULT 'medium',
  status          ENUM('to_do','in_progress','waiting','pending_approval','revision_required','completed','cancelled') DEFAULT 'to_do',
  description     TEXT,
  notes           TEXT,
  created_at      DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME ON UPDATE CURRENT_TIMESTAMP,
  completed_at    DATETIME NULL,
  INDEX idx_tasks_assignee_status (assignee_id, status),
  INDEX idx_tasks_due (due_date),
  INDEX idx_tasks_client (client_id),
  INDEX idx_tasks_parent (parent_task_id)
)

task_comments (
  id          INT PK AUTO_INCREMENT,
  task_id     INT NOT NULL REFERENCES tasks(id),
  user_id     INT NOT NULL REFERENCES users(id),
  comment     TEXT NOT NULL,
  created_at  DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_comments_task (task_id)
)

task_history (
  id           INT PK AUTO_INCREMENT,
  task_id      INT NOT NULL REFERENCES tasks(id),
  changed_by   INT REFERENCES users(id),
  field_name   VARCHAR(50),
  old_value    VARCHAR(255),
  new_value    VARCHAR(255),
  changed_at   DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_history_task (task_id)
)

-- CONTENT (mirrors Google Sheet row, keyed by Google Sheet ID) -------
content (
  id                 INT PK AUTO_INCREMENT,
  sheet_row_id        INT UNIQUE NOT NULL,    -- Google Sheet ID, displayed read-only in the calendar grid
  client_id           INT REFERENCES clients(id),
  content_date        DATE,
  content_type        VARCHAR(50),
  content_topic       VARCHAR(200),
  caption              TEXT,
  platform             VARCHAR(50),
  assigned_to          INT REFERENCES users(id),   -- SMM owner
  designer_id          INT REFERENCES users(id),   -- production assignee
  status               VARCHAR(50),
  approval_status      VARCHAR(50),
  feedback             TEXT,
  revision_count       INT DEFAULT 0,
  design_deadline      DATE,
  final_deadline       DATE,
  published_date       DATE,
  notes                TEXT,
  last_synced_at       DATETIME,
  created_at           DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at           DATETIME ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_content_client (client_id),
  INDEX idx_content_status (status)
)

content_history (
  id           INT PK AUTO_INCREMENT,
  content_id   INT NOT NULL REFERENCES content(id),
  changed_by   INT REFERENCES users(id),
  field_name   VARCHAR(50),
  old_value    VARCHAR(255),
  new_value    VARCHAR(255),
  changed_at   DATETIME DEFAULT CURRENT_TIMESTAMP
)

-- REVISIONS -------------------------------------------------------------
revisions (
  id              INT PK AUTO_INCREMENT,
  content_id      INT NULL REFERENCES content(id),
  task_id         INT NULL REFERENCES tasks(id),
  revision_number INT NOT NULL,
  feedback        TEXT,
  submitted_by    INT REFERENCES users(id),   -- who logged the client's feedback
  assigned_to     INT REFERENCES users(id),   -- who must action it
  status          ENUM('open','in_progress','completed') DEFAULT 'open',
  created_date    DATETIME DEFAULT CURRENT_TIMESTAMP,
  completion_date DATETIME NULL,
  UNIQUE KEY uq_revision (content_id, task_id, revision_number),
  INDEX idx_revisions_content (content_id)
)

-- COMMUNICATIONS -------------------------------------------------------
communications (
  id                INT PK AUTO_INCREMENT,
  client_id         INT NOT NULL REFERENCES clients(id),
  project_id        INT NULL REFERENCES projects(id),
  content_id        INT NULL REFERENCES content(id),
  comm_type         ENUM('whatsapp','phone','email','meeting','other') NOT NULL,
  message           TEXT,
  added_by          INT REFERENCES users(id),
  comm_date         DATE NOT NULL,
  comm_time         TIME,
  follow_up_date    DATE NULL,
  notes             TEXT,
  created_at        DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_comm_client (client_id)
)

-- NOTIFICATIONS ----------------------------------------------------------
notifications (
  id              INT PK AUTO_INCREMENT,
  user_id         INT NOT NULL REFERENCES users(id),   -- recipient
  title           VARCHAR(150),
  message         TEXT,
  type            ENUM('new_task','reassignment','deadline_approaching','overdue','approval_update','revision_request','production_task','task_completed') NOT NULL,
  related_task_id INT NULL REFERENCES tasks(id),
  related_content_id INT NULL REFERENCES content(id),
  is_read         BOOLEAN DEFAULT FALSE,
  created_at      DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_notif_user_read (user_id, is_read)
)

-- ACTIVITY LOGS ------------------------------------------------------------
activity_logs (
  id            INT PK AUTO_INCREMENT,
  user_id       INT REFERENCES users(id),
  action        VARCHAR(100),          -- e.g. 'CREATE_CLIENT', 'STATUS_CHANGE'
  entity_type   VARCHAR(50),           -- 'client','task','project','content',...
  entity_id     INT,
  description   VARCHAR(255),
  created_at    DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_activity_entity (entity_type, entity_id),
  INDEX idx_activity_user (user_id)
)
```

### 3.3 Design notes
- Every FK relationship uses `ON DELETE RESTRICT` by default (never cascade-delete business data); soft-deletes (`status = 'inactive'`/`deleted_at`) preferred over hard deletes for `users` and `clients`.
- `content.sheet_row_id` stores the Google Sheet ID for mirror relationships; the API returns it as the read-only calendar ID value.
- `task_history` / `content_history` give you the audit trail needed for monthly reports and activity logs without re-deriving state.
- Composite indexes on `(assignee_id, status)` and `(user_id, work_date)` are chosen specifically because the employee dashboard and attendance views filter on exactly those pairs.

---

## 4. API Architecture

Consistent envelope for all responses:
```json
{ "success": true, "message": "Task created successfully", "data": {} }
```

### Route map

```
/api/auth
  POST   /login
  POST   /logout
  POST   /refresh-token
  GET    /me

/api/users                (admin only, except /me-adjacent)
  GET    /                list + filters (department, role, status)
  POST   /                create employee
  GET    /:id
  PUT    /:id
  PATCH  /:id/status       activate/deactivate
  DELETE /:id

/api/departments
  GET    /
  POST   /                (admin)
  PUT    /:id              (admin)

/api/clients
  GET    /                 list + search/filter/pagination
  POST   /                 (admin)
  GET    /:id               client 360 aggregate
  PUT    /:id                (admin)
  DELETE /:id                (admin)

/api/projects
  GET    /
  POST   /
  GET    /:id
  PUT    /:id
  DELETE /:id

/api/tasks
  GET    /                  filters: assignee, client, project, status, priority, due range
  POST   /
  GET    /:id
  PUT    /:id
  PATCH  /:id/status         employee-permitted subset
  PATCH  /:id/reassign        (admin)
  DELETE /:id                 (admin)
  POST   /:id/comments
  GET    /:id/history

/api/content                  proxies to Google Apps Script via integrations/googleSheets
  GET    /                    fetch latest (Google Sheet ID returned as the grid ID value)
  POST   /                    create row
  PUT    /:id                  update (server resolves the calendar ID to its CRM mirror)
  DELETE /:internalId
  POST   /:internalId/assign-production   triggers auto production-task creation (Section 20/21)

/api/revisions
  GET    /?contentId=&taskId=
  POST   /
  PATCH  /:id/status

/api/communications
  GET    /?clientId=
  POST   /

/api/notifications
  GET    /                    (current user's)
  PATCH  /:id/read
  PATCH  /read-all

/api/attendance
  POST   /login-ping           (or folded into /auth/login)
  POST   /logout-ping
  GET    /                     (admin: all; employee: own)
  GET    /summary?month=&userId=

/api/reports
  GET    /employee?userId=&month=
  GET    /client?clientId=&month=
  GET    /department?departmentId=&month=
  GET    /export?type=&format=pdf|csv&...            streams file

/api/activity-logs
  GET    /?entityType=&entityId=&userId=&from=&to=
```

### Middleware chain (every protected route)
```
requestLogger → helmet/cors → authenticate(JWT) → authorize(roles/permissions) → validate(zod/express-validator) → controller → service → repository → response formatter → centralized error handler
```

---

## 5. Frontend Architecture

```
src/
├── components/       shared UI (DataTable, Modal, Toast, StatusBadge, Sidebar, Topbar...)
├── pages/            route-level screens (Dashboard, Clients, ClientDetail, Projects, Tasks,
│                      ContentCalendar, Employees, Attendance, Reports, Notifications, Login)
├── layouts/           AdminLayout, EmployeeLayout, AuthLayout
├── hooks/              useAuth, usePermissions, useDebouncedSearch, usePagination
├── services/            axios instances per resource (clientsApi, tasksApi, contentApi, ...)
├── context/             AuthContext, ThemeContext (dark/light), NotificationContext
├── utils/               formatDate, calculateDuration, permissionCheck helpers
├── constants/            roles, statuses, priorities, departments enums (mirrors backend enums)
└── routes/               ProtectedRoute, RoleRoute, route config
```

- **Routing:** React Router with a `RoleRoute` wrapper that redirects unauthorized roles — understood as UX convenience only; the backend remains the actual authorization boundary.
- **State:** Context + hooks is sufficient at this scale; no need for Redux. Server state (lists, detail views) fetched via a small `useQuery`-style hook wrapping Axios with cache/pagination — or React Query if the team prefers a dependency for it.
- **Forms:** React Hook Form + Zod resolver, with the same Zod schemas conceptually mirrored (not literally shared, since front/back are separate packages) between client and server validation.
- **Theming:** CSS variables for the two brand colors (`#3F7ED1`, `#C07DF4`) plus black, with a `data-theme="dark"` attribute toggle persisted to `localStorage`.

---

## 6. Google Apps Script Architecture

```
google-apps-script/content-calendar/
├── Code.gs           doGet / doPost router, auth token check
├── SheetService.gs   CRUD against the Sheet (ID generation, row lookup)
├── Utils.gs          date helpers, response formatting
└── appsscript.json   manifest
```

Flow:
```
Node backend (integrations/googleSheets/contentSheetClient.js)
   → HTTPS POST to Apps Script Web App URL (with a shared secret header)
   → Code.gs verifies secret → SheetService.gs performs CRUD
   → returns JSON (including the sheet ID shown in the grid)
   → Node backend strips/rehomes the ID before responding to frontend
```

- The Web App is deployed with **"Execute as: Me", "Who has access: Anyone with the link" + a custom shared-secret header** validated inside `Code.gs` — this is the practical way to gate access without OAuth complexity, given Sheets is being used as a lightweight data store rather than a user-facing surface.
- `SheetService.gs` owns ID generation: IDs are sequential and monotonic, shown in the read-only grid column, and used for API calls; the internal Prisma ID remains private.
- Node's `contentSheetClient.js` is the **only** file allowed to hold `GOOGLE_APPS_SCRIPT_URL` / secret; no other backend module talks to Sheets directly.

---

## 7. Role / Permission Matrix

| Capability | Admin | Employee |
|---|:---:|:---:|
| Login/logout | ✅ | ✅ |
| View own dashboard | ✅ | ✅ |
| View all dashboards/stats | ✅ | ❌ |
| Manage employees (CRUD) | ✅ | ❌ |
| Manage departments | ✅ | ❌ |
| Manage clients (CRUD) | ✅ | View assigned only |
| Manage projects (CRUD) | ✅ | View assigned only |
| Create/assign tasks | ✅ | ❌ (create own sub-notes only) |
| Update own assigned task status | ✅ | ✅ |
| Reassign tasks | ✅ | ❌ |
| Add task comments | ✅ | ✅ (on own/assigned tasks) |
| Content calendar CRUD | ✅ | Create/update within permission scope (e.g., SMM role) |
| Approve/reject content | ✅ | Department-dependent (configurable) |
| Manage revisions | ✅ | Update assigned revisions |
| View communication history | ✅ | View for own clients |
| Add communication record | ✅ | ✅ (where permitted) |
| View attendance (all) | ✅ | Own only |
| View activity logs | ✅ | ❌ |
| View/generate reports | ✅ | ❌ (or own summary only, if desired later) |
| Manage notifications (system-wide) | ✅ | Manage own (read/unread) |
| System settings | ✅ | ❌ |

*Enforcement point:* every row above maps to an `authorize(permission)` middleware check server-side — the frontend matrix only drives what's rendered, never what's allowed.

---

## 8. Phase Plan

| Phase | Scope |
|---|---|
| **1** | Project foundation: Vite/React app, Express app, Prisma + MySQL wiring, env config, base folder structure, base routing/layout, README. *(Starting now, per your instruction.)* |
| **2** | Auth & Users: JWT auth, bcrypt, login/logout, protected routes, role middleware, seed admin user, employee CRUD (admin). |
| **3** | Departments, Clients, Services: CRUD + client 360 shell (tabs with placeholders). |
| **4** | Projects & Tasks core: CRUD, status/priority enums, task comments, task history logging. |
| **5** | Employee & Admin Dashboards: real aggregation queries (today/overdue/upcoming), charts (Recharts). |
| **6** | Attendance: login/logout session tracking, duration calc, missed-logout handling, admin views. |
| **7** | Google Apps Script integration + Content Calendar: Sheet script, Node proxy layer, hidden ID handling, content CRUD in UI. |
| **8** | SMM workflow + Revisions: revision tracking, approval statuses, production-task auto-generation (deadline − 2 days), parent/child task linkage. |
| **9** | Notifications: triggers for the 8 event types, notification center UI. |
| **10** | Communication history + Global search: cross-entity search with filters/pagination. |
| **11** | Activity Logs: system-wide audit trail wired into all mutating actions. |
| **12** | Monthly Reports + PDF/Excel export. |
| **13** | UI/UX polish: dark/light mode, responsive breakpoints, empty/error/loading states, branding pass. |
| **14** | Security hardening + full QA pass: rate limiting, headers, edge cases, unauthorized-access tests. |
| **15** | Final acceptance review against Section 47 checklist. |

Each phase follows: inspect → implement → test → fix → document → **stop and report**, per your development rules. No phase after 1 begins without your explicit go-ahead.

---

## 9. Technical Risks

| Risk | Mitigation |
|---|---|
| Google Sheets as a data store under concurrent writes (race conditions on ID generation) | Apps Script `LockService` around row-append/ID-increment; keep Sheets writes narrow and fast |
| Sheets API latency affecting Content Calendar UX | Node-side caching in `content` table (`last_synced_at`), background refresh instead of sync-on-every-read |
| Internal Prisma ID leaking to frontend | Central DTO/serializer layer for all `content` responses; add an automated test asserting `sheet_row_id`/raw ID never appears in `/api/content` payloads |
| Auto production-task logic drifting from spec if deadlines edited later | Recompute production deadline as a derived value tied to `final_deadline`, not a one-time snapshot, or explicitly document it as a snapshot with a re-trigger action |
| Scope creep (feature list is very large) | Strict phase gating per Section 40/41 — no cross-phase work without explicit "START PHASE N" |
| Missed logout sessions corrupting attendance stats | Auto-close sessions past a configurable cutoff (e.g., midnight) with `session_status = 'auto_closed'` and flag for admin review, rather than silently computing wrong durations |
| Role/permission logic duplicated and drifting between frontend and backend | Single source of truth for enums/permissions in a shared constants doc; backend is canonical, frontend matrix is generated/reviewed against it |

---

## 10. Dependencies

**Frontend:** react, react-dom, vite, react-router-dom, axios, react-hook-form, zod, @hookform/resolvers, lucide-react, recharts

**Backend:** express, @prisma/client, prisma (dev), jsonwebtoken, bcryptjs, cors, helmet, express-rate-limit, dotenv, zod or express-validator, pdfkit or puppeteer (PDF export), exceljs (Excel export), multer (profile image upload)

**Database:** MySQL 8+, Prisma migrations

**External:** Google Apps Script (Sheets API surface via script), no other third-party SaaS required for this internal-only version

---

## 11. Development Progress Checklist

- [ ] Phase 1 — Project foundation
- [ ] Phase 2 — Auth & Users
- [ ] Phase 3 — Departments, Clients, Services
- [ ] Phase 4 — Projects & Tasks core
- [ ] Phase 5 — Dashboards
- [ ] Phase 6 — Attendance
- [ ] Phase 7 — Google Apps Script + Content Calendar
- [ ] Phase 8 — SMM workflow + Revisions + Production automation
- [ ] Phase 9 — Notifications
- [ ] Phase 10 — Communication history + Global search
- [ ] Phase 11 — Activity logs
- [ ] Phase 12 — Monthly reports + export
- [ ] Phase 13 — UI/UX polish (theme, responsive, branding)
- [ ] Phase 14 — Security hardening + QA
- [ ] Phase 15 — Final acceptance review

---

## Next Step

This document is the "Master Requirements → Architecture" deliverable your prompt calls for. Hand this file (along with the original master prompt) to **Claude Code**, pointed at `E:\6.SAGE CRM\Sage-Crm`, and give it the same `START PHASE 1` instruction — it will inspect the actual folder contents first, as your rules require, before writing anything.
