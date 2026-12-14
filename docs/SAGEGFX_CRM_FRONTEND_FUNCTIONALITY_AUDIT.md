# Frontend functionality audit

| Feature | Classification | Evidence / boundary |
|---|---|---|
| Authentication | Persisted/backend-dependent | JWT login/refresh/logout and attendance session linkage in Django auth services |
| Dashboard | API-backed | dashboard services aggregate database records |
| Tasks/projects/clients/employees | API-backed | frontend service modules issue CRUD/actions; role/scope enforced by API |
| Leads/proposals | Persisted records; delivery is external | proposal create/status APIs persist; mailto/WhatsApp opens drafts only |
| Content calendar | Mixed | CRM calendar CRUD is API/database-backed; refresh reloads CRM. Apps Script integration exists for workspaces; connection status is separate read-only ping |
| Client approvals/revisions | Persisted workflow | approval/revision API routes and services |
| Communications | Persisted records | communications endpoints; no sender implementation inferred |
| Attendance | Server persisted | login opens and logout closes session; personal page reads summaries and displays a timer derived from the persisted session. Checkout ends the session through the real logout endpoint; no independent manual punch endpoint exists |
| Notifications | Persisted | server list/read operations; backend workflow generation |
| Activity log | Backend generated/read-only | event writes in server services; frontend filters/reads |
| Reports/export | Backend generated | report API and export blob/download flow |
| Search/filter/sort/dialog state | Frontend interaction | local or request-query state; does not imply business record persistence unless service is called |
| Toast messages | Ephemeral presentation | ToastContext timers remove notices; not notification records |

## User-prioritized investigations

### Content synchronization

There are separate operations, not one generic simulated sync: ContentCalendar initial/refresh list requests read CRM API data; admin connection verification calls `/content/sync-status`; Django calls Apps Script `ping`, and workspace actions call Apps Script actions. Configuration is validated as HTTPS `script.google.com/.../exec` with shared secret. A source-level connection implementation is present. Whether the configured deployment is currently reachable requires live credentials/network and a runtime invocation. The verify action is not a write or a full CRM-to-Sheets reconciliation.

### Proposal delivery

Saving a proposal is real API persistence. Delivery buttons open a prefilled external email/WhatsApp draft. CRM does not send the message or verify delivery. Updating status to sent is a user-entered record, explicitly labeled external.

### Attendance

Attendance is not a React-only timer. Django login inserts an attendance row and activity; logout closes it and computes duration; session refresh validity depends on the open row. `MyAttendance` fetches today/month summaries. Server auto-close and admin correction paths are present in attendance services. No manual punch control is implemented on this page.

## Other backend-dependent gaps / qualifications

Environment-specific integrations cannot be certified from source alone. Django app modules should be assessed endpoint-by-endpoint; the current implementation has actual views/routes/services across many apps, while older project notes may reflect an earlier migration checkpoint. For exact route coverage, consult `SAGEGFX_CRM_REACT_DJANGO_API_MAPPING.md`. No UI behavior is called fully functional solely because an `onClick` exists: the corresponding API/external side effect above is followed.
