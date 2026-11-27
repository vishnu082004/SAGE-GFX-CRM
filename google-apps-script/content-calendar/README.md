# SageGFX CRM Content Calendar Apps Script

This web app is the server-side bridge between the Node backend and the
existing Google Sheet. The browser never calls Apps Script directly.

## Sheet contract

The content API uses the existing `Content Calendar` tab with exactly these five
columns:

`ID | Content Date | Client | Platform | Topic`

Department ownership is stored in the CRM mirror, not as an extra Sheet column.
The script does not append or rewrite headers; mismatched sheets fail closed and
are left untouched for manual review.

The Content Calendar API does not create tabs or rewrite headers. Missing tabs
return `SHEET_NOT_FOUND`; missing or mismatched headers return `SHEET_INVALID`.
IDs are generated under a script lock and the high-water mark is kept in
`CONTENT_LAST_ID`.

## Deploy

1. Open the existing spreadsheet and choose **Extensions > Apps Script**.
2. Install `Code.gs`, `SheetService.gs`, `WorkspaceService.gs`, `Utils.gs`, and `appsscript.json`.
   Enable **Show appsscript.json manifest file** in Project Settings if needed.
3. Under **Project Settings > Script properties**, set:
   - `SPREADSHEET_ID` to `1hRbozu1O2IYxoYsxO_iEswSSg94rAYzal59Tc9Avw0k`.
   - `SHARED_SECRET` to a newly generated random value of at least 32 characters.
4. To generate the secret without printing it, run in PowerShell:

   ```powershell
   $secret = node -e "process.stdout.write(require('crypto').randomBytes(32).toString('hex'))"
   Set-Clipboard -Value $secret
   ```

   Paste the same value into the Script Property and `legacy_backup/backend/.env`. Rotate
   previously exposed values. Never put the secret in source code or a URL.
5. Keep the existing deployment. Under **Deploy > Manage deployments**, edit
   the existing web app and select **New version** after uploading the updated
   files. Do not create another deployment. Keep its current execution identity
   and access setting.
6. Keep using the same `/exec` URL and backend credentials.
7. Set these backend values in `legacy_backup/backend/.env`, one value per line:

   ```env
   GOOGLE_APPS_SCRIPT_URL=https://script.google.com/macros/s/ACTUAL_DEPLOYMENT_ID/exec
   GOOGLE_APPS_SCRIPT_SECRET=<same value as SHARED_SECRET>
   GOOGLE_APPS_SCRIPT_TIMEOUT_MS=45000
   ```

   Keep the existing values and restart the backend after updating code.

## Request contract

Send `POST` JSON with `{ "secret": "...", "action": "ping" }`. Supported
actions are `ping`, `list`, `get`, `create`, `update`, and `delete`. Responses
use `{ "ok": true, "data": ... }` or
`{ "ok": false, "error": { "code": "...", "message": "..." } }`.
Create requests may include a UUID `requestId`; retries with the same key return
the original row for 30 days instead of appending a duplicate.
The `list` action returns `data` as an array of content records. An empty tab
returns `{ "ok": true, "data": [] }`.
Apps Script web apps generally use HTTP 200 for application errors, so inspect
the JSON envelope.

## Dynamic department workspaces

The dynamic workspace is separate from the legacy `Content Calendar` tab and
never changes its fixed headers or records. On first use, Apps Script creates
only missing `SEO`, `SMM`, `Graphic Design`, `Video & Reel Editing`, and
`Content Workspace Metadata` tabs. The former `Video Editing` name is accepted
as an input alias; an existing `Video Editing` tab is left untouched. Each
department tab contains its visible `ID` column and editable columns; metadata
stores stable column IDs, types, dropdown options, and a concurrency version.
New tabs start with headers and no rows. Existing department tabs are adopted
only when their headers match the supported schema. Unknown layouts are
reported for administrator review without rewriting or migrating their data.

After deploying an updated Web App version, run
`npm run test:content-workspace-live` from `legacy_backup/backend/` to exercise row, cell, and
column operations against the configured sheet. The check uses uniquely named
probe data and removes only those probe rows and its probe column afterward.

New department tabs use this visible planner layout (the stable row ID remains
the sheet's first, internal column):

`Channel | Day | Status | Date | Time | Post Topic/Type | Copy | Visual Drive Link | Link to Assets`

Day is derived from Date in the spreadsheet timezone. Workspace structure and
rows change only after an Admin explicitly saves changes or invokes a mutation
action.

The Admin's All Departments view combines the department workspaces. Existing
workspace tabs and headers are not replaced; unknown layouts return an error
for review. The legacy Content Calendar tab is not changed.

`workspaceList` and `workspaceGet` retrieve column definitions and department
rows. Supported mutations are `workspaceAddRow`, `workspaceUpdateCell`,
`workspaceDeleteRow`, `workspaceAddColumn`, `workspaceUpdateHeader`,
`workspaceDeleteColumn`, and `workspaceSave`. Writes include the department
and expected version; stale versions are rejected with `CONFLICT`. Column
types are `text`, `number`, `date`, `time`, `dropdown`, and `url`.

The backend exposes `GET /api/content/workspace/actions/workspaceList`,
`GET /api/content/workspace/actions/workspaceGet`, and Admin-only POST action
routes under `/api/content/workspace/actions/<action>`; the existing
`GET /api/content/workspace` and `POST /api/content/workspace` aliases remain
available. Employees can read only their own department workspace. The CRM's
canonical `Video / Reel Editing` department maps to the `Video & Reel Editing`
workspace. Only Admins can edit rows or structure.

`doGet` returns a JSON service health response without exposing any secret.
Authenticated `ping` opens the configured spreadsheet with
`SpreadsheetApp.openById`, checks the existing tab and validates all headers.
It is read-only.

## Backend diagnostics and PowerShell procedure

See [docs/google-sheets-integration.md](../../docs/google-sheets-integration.md)
for the administrator diagnostic endpoint, Windows PowerShell checks, expected
success response, and error-code troubleshooting.
