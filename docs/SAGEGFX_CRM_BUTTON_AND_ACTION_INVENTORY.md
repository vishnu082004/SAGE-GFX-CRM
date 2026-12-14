# Button and action inventory

This inventory groups repeated controls by actual handler outcome. The page source is the authoritative per-instance listing; this avoids suggesting every row button has the same permission or side effect.

| Page/area | Action | Handler outcome | Classification |
|---|---|---|---|
| Sidebar/header | route link, theme toggle, search, notification bell | navigate, change theme, API search, poll/read notifications | Functional UI/API |
| Login | submit, show/hide password, retry API | authenticate, local visibility toggle, health retry | API + local |
| Dashboard | KPI/quick action links | navigate to relevant route | Navigation |
| Tasks | search/filter/sort/page | API query or local presentation state; table reflects response | API/query |
| Tasks | create/edit/status/priority/assign/comment | task API writes | Persisted |
| Projects | create/edit/delete/detail/milestone actions | project/milestone API operations | Persisted |
| Leads | add/edit/delete/stage/proposal save | lead/proposal API mutations | Persisted |
| Leads | Email / WhatsApp | opens encoded `mailto:` or `wa.me` draft | External handoff; not sent by CRM |
| Leads | Mark sent externally/status selector | updates proposal status/sent marker via API | Persisted assertion by user |
| Clients | create/edit/status/delete/open detail | client API operation or route navigation | Persisted/navigation |
| Content calendar | Refresh CRM | GET content list (optional refresh flag) | CRM reload, not Sheets write |
| Content calendar | Verify Sheets connection | GET sync-status, backend Apps Script `ping` | Live read-only connectivity check |
| Content calendar | add/edit/delete/retry cell | content API request, visible save/failure state | Persisted CRM data |
| Content calendar | search/sort/resize/copy/paste | local view/edit state; paste triggers save | Local + API save |
| Department workspace | row/cell/column operations | backend proxy to Apps Script action | External sheet write if configured/authorized |
| Approval center | submit/respond/finalize/revise | approval/revision API operations | Persisted workflow |
| Communications | create/filter/open client | communication API write/query/navigation | Persisted/navigation |
| Employees | add/edit/status/registration review | user API operations | Persisted |
| My attendance | no check-in/check-out controls | fetch personal summary/month | Read-only API |
| Attendance overview | date/month/department/session filters | attendance API queries | API/query |
| Attendance overview | correct session | PATCH persisted correction | Persisted |
| Reports | filters/select/export | report API; export downloads response blob | API/file output |
| Activity logs | search/filter/paginate/open record | read-only API query/navigation | Read-only |
| Notifications | mark read/read all/open related | notifications API mutation/navigation | Persisted |

Buttons rendered by common `Modal`, `ConfirmDialog`, and forms map to cancel/close/submit handlers supplied by their caller. Toasts indicate completion of the handler's actual API action; exceptions are rendered as errors. Proposal success messaging explicitly distinguishes recording from external sending.

## Key action evidence

- `ContentCalendar.jsx`: `refresh` invokes `load(true)`; `verifySheetsConnection` invokes `contentApi.syncStatus()`.
- `Leads.jsx`: `saveProposal` calls `leadsApi.createProposal`; `openProposalDraft` calls `window.open` with mailto/wa.me; `changeProposalStatus` marks externally sent.
- `MyAttendance.jsx`: fetches `myToday` and `myMonth` only.
- `Login.jsx` plus backend authentication services: server creates the attendance session; logout service closes it.
