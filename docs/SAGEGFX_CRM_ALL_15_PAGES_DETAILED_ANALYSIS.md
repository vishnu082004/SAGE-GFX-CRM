# Detailed page analysis (requested 15 areas)

The prompt refers to a single TSX file that is not present. These findings are from the split current source under `frontend/src/pages/`, `components/`, and `services/`. Source citations below identify the page/service files; use the component names and routes in the overview for the hierarchy. Dynamic record values depend on the live API/database and are not hardcoded in the UI.

## 01 Dashboard

**Actual pages:** `Home.jsx`, `AdminDashboard.jsx`, `EmployeeDashboard.jsx`, `components/dashboard/ContentManagementOverview.jsx`. `Home` branches by account role. Dashboard summaries are fetched from dashboard services; cards/charts are computed from response aggregates. Admin dashboard has eight KPI cards, a seven-day attendance chart built from persisted attendance rows, department cards, recent activity, and employee workload search/department filtering/sorting/pagination. Google Sheets KPI in ContentManagementOverview calls `contentApi.syncStatus()` and reports connected/not-configured/unavailable; it is a status probe, not a sync operation. Data remains API-dependent.

## 02 Tasks

**Pages:** `Tasks.jsx`, `TaskDetail.jsx`; form `TaskForm.jsx`; services `tasksApi.js`. List supports API filters, searching, pagination/sorting as implemented in page state, task create/edit/status/priority/assignment and a table/Kanban switch. The Kanban groups exact backend statuses into four display lanes and retains each status badge. Selecting a task opens `TaskDetailDrawer` with status, priority, description, assignee, department, creator, due date and comments; a link opens the full detail route. Department filter is admin-only. Persisted API operations, not merely local state.

## 03 Projects

**Pages:** `Projects.jsx`, `ProjectDetail.jsx`; `ProjectForm.jsx`; `projectsApi.js`. Project records and related client/department/manager/team/milestones/tasks come from API. Create/update/delete and milestone actions call services. Progress is a server-derived/project response value; do not infer it from card width. Detail route links to related tasks and client. Fields/options are assembled from API options plus form validation.

## 04 Leads and proposals

`Leads.jsx` defines stages `new`, `contacted`, `qualified`, `proposal`, `won`, `lost`. The page has four API-derived KPI cards, search, stage filters, inline stage updates, a selected lead brief/notes panel, proposal history and modal forms. Lead fields include name, company, contact person, email, phone, source, status, estimated value, follow-up date, assigned department, owner, notes. Proposals have title, amount, status, delivery channel and notes. Email/WhatsApp buttons create external drafts; CRM does not deliver messages. Convert to client creates a client from lead contact data and marks the lead Won, with source lead ID in client notes. These are separate API writes with a compensating client delete if the lead update fails, not one transaction.

## 05 Clients

**Pages:** `Clients.jsx`, `ClientDetail.jsx`; form `ClientForm.jsx`; service `clientsApi.js`. Directory/detail data and related projects/tasks/communications/history are API-backed. Create/edit/status and supported delete operations persist. The form loads service options from Django and stores selected services in the existing `client_services` relation. Search/filter and client navigation are page-level controls; detail is selected by `/clients/:id`.

## 06 Content calendar

**Pages:** `ContentCalendar.jsx`, `MasterContentCalendar.jsx`; related `DepartmentWorkspaces.jsx`, `ClientApprovalCenter.jsx`; components under `components/content/`. ContentCalendar renders exact columns **ID, Content Date, Client, Platform, Topic**; supports search, sorting, keyboard edit, copy/paste, resize, add/delete, retry and API save. **Refresh CRM** reloads CRM records. Admin-only **Verify Sheets connection** calls `/content/sync-status` which performs an Apps Script `ping`; department workspace actions call Apps Script actions. Distinguish those flows: the button does not assert bidirectional master-data sync. Content creation/update records persist via API; a failed save has visible failed state.

## 07 Communications

**Page:** `Communications.jsx`; `CommunicationViews.jsx`, `CommunicationForm.jsx`; `communicationsApi.js`. Communication records include linked client/project where available, communication type, subject/summary, responsible employee and date/time. Save calls API and persists. Related-client navigation links to client detail. No evidence of an outbound email/messaging sender in this form.

## 08 Employees

**Pages:** `Employees.jsx`, `EmployeeRegister.jsx`, `CredentialSetup.jsx`; `EmployeeForm.jsx`; `usersApi.js`. Directory cards show employee identity, department, assigned task count, email and account status; Super Admin also sees today's attendance state. Assigned-task links use task filters. Search and filters load API data. Add/update/status and registration approval use backend operations; account credentials are handled by onboarding/credential routes.

## 09 My Attendance

`MyAttendance.jsx` fetches today's server summary and monthly data through `attendanceApi`. Login inserts an open server attendance row; logout closes it and stores duration. The page polls the server summary and renders a live elapsed timer from persisted session timestamps. Check out calls the existing logout API and ends the authenticated session. Check in is still recorded by signing in; no independent manual punch endpoint exists.

## 10 Attendance overview

**Pages:** `Attendance.jsx`, `EmployeeAttendance.jsx`; `AttendanceMonth.jsx`, `CorrectSessionDialog.jsx`. Admin views include daily/monthly summaries and session list with date/department/month filters and employee links. Correction calls `PATCH /attendance/sessions/:id`; it is a persisted server correction. Summary status and time values are API-computed. No manually initiated check-in/out action is shown.

## 11 Departments

`Departments.jsx` uses selectable API-backed cards with actual relation counts. Selecting a department loads active team members, tasks and projects via existing list endpoints. The canonical frontend departments are SEO, SMM, Web Development, Videography, Video Editing (`constants/contentDepartments.js`). The requested counts 3/2/6/1/3 are desired business figures, not constants enforced by this page. Counts reflect current records; no source guarantees those counts are met.

## 12 Performance

**Pages:** `Performance.jsx`, `MyPerformance.jsx`; `reportsApi.js`. Company/employee performance is report API data scoped by backend. Month/team selection, employee search, score table, tier-distribution pie, department-average pie, and team-level task-completion chart data are API-backed. Tier groups are 85–100, 65–84, and 0–64. Exact score formula resides in report services and is data/period dependent.

## 13 Reports

`Reports.jsx` loads available report types/options and supports filters and exports through `reportsApi.js`. Export requests a backend file response and browser download/object URL; it is a real file-generation path, subject to backend/API success. It is not just a fake download button. Report output depends on API report type and filter values.

## 14 Activity logs

`ActivityLogs.jsx` loads filtered audit entries through `activityApi.js`; search/category/date/pagination controls map to request parameters as implemented. It is read-only; events are written by backend workflows. Admin gating is enforced in route/API policy. Record links are derived from entity type where available.

## 15 Notifications

`Notifications.jsx` and `NotificationBell.jsx` read persisted notifications through `notificationsApi.js`. Unread count is periodically refreshed; mark-one/read-all call API routes and update server state. Notification generation belongs to backend workflow/service events, not arbitrary browser success toasts. Related links use associated entity data when present.

## Verification limitations

The repository has no monolithic component requested by the prompt. This section documents actual route-level pages, not nonexistent dashboard sections or invented datasets. Exact column inventories for every page are declared in each page's table JSX; source is linked by filename above. Dynamic data schemas and calculations are described further in the data and API mapping files. This documentation task did not execute the UI, call external Apps Script, or query production data.
