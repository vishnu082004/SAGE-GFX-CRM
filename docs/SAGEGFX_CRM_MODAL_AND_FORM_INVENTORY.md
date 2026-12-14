# Modal and form inventory

Inventory is based on form/dialog components and their page call sites. Several forms render inline cards rather than modal overlays; the visual container should not be misreported as a modal.

| Form/dialog | Fields / controls | Submit effect | Source |
|---|---|---|---|
| Login | identifier, password, account type; password visibility | Auth API login and route to home | `pages/Login.jsx` |
| Employee registration | registration fields and requested department/account data | registration API; pending approval workflow | `pages/EmployeeRegister.jsx` |
| Credential setup | invitation/setup token and new credential fields | credential setup API | `pages/CredentialSetup.jsx` |
| Employee form | employee identity/contact/designation/department/role/status fields | create/update employee API | `components/EmployeeForm.jsx`, `pages/Employees.jsx` |
| Client form | company/contact/status/service/notes fields | client API create/update | `components/ClientForm.jsx`, `pages/Clients.jsx` |
| Project form | name/client/department/manager/team/dates/status/priority/description fields | project API create/update | `components/ProjectForm.jsx`, `pages/Projects.jsx` |
| Task form | title/description/project/assignee/department/priority/status/due date fields | task API create/update | `components/TaskForm.jsx`, `pages/Tasks.jsx` |
| Communication form | client/project/type/subject/summary/responsible/date fields | communication API create | `components/communications/CommunicationForm.jsx` |
| Content form | content metadata and assignment fields | content API create/update | `components/content/ContentForm.jsx` |
| Lead form | name (required), company, contact, email, phone, source, stage, estimated value, follow-up, department, owner, notes | lead create/update API | `pages/Leads.jsx` |
| Proposal form | title (required), amount, status, delivery channel, notes | proposal create API; does not send | `pages/Leads.jsx` |
| Correct attendance session | correction date/time/reason fields | PATCH attendance session API | `components/CorrectSessionDialog.jsx` |
| Content detail | record details/actions and approval/revision controls as applicable | related content/approval/revision API | `components/content/ContentDetailModal.jsx` |
| Confirm dialog | confirmation message and cancel/confirm | caller-provided destructive/action callback | `components/ConfirmDialog.jsx` |

## Validation notes

The Login form uses React Hook Form and Zod for required identifier/password. Lead requires name and valid email input when supplied; estimated amount is nonnegative, step .01; stage and delivery use explicit option sets. Content sheet grid requires date, platform, topic length at least two characters before creating a row; edit constraints include max lengths for client/platform/topic. Other form schemas and required attributes are defined in the named component files and duplicated by server validation. Server validation remains authoritative.

`Modal.jsx` is a reusable presentation wrapper; not every form is hosted inside it. `CorrectSessionDialog` is a dialog. Project/task/client forms may be composed inline or inside `Modal` depending on page state. No assumed form should be considered implemented solely because a reusable modal exists.
