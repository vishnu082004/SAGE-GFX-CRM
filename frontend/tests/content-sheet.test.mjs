import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const page = fs.readFileSync(path.join(root, 'src/pages/ContentCalendar.jsx'), 'utf8');
const backend = path.resolve(root, '../legacy_backup/backend');
const service = fs.readFileSync(path.join(backend, 'src/services/content.service.js'), 'utf8');
const script = path.resolve(root, '../google-apps-script/content-calendar');
const sheet = fs.readFileSync(path.join(script, 'SheetService.gs'), 'utf8').replace(/\r\n/g, '\n');
const utils = fs.readFileSync(path.join(script, 'Utils.gs'), 'utf8').replace(/\r\n/g, '\n');
const styles = fs.readFileSync(path.join(root, 'src/styles/ui.css'), 'utf8');

assert.ok(page.includes("const SHEET_HEADERS = ['ID', 'Content Date', 'Client', 'Platform', 'Topic']"), 'grid is fixed to the exact five headers');
assert.ok(page.includes("contentApi.list(refresh ? { refresh: 'true' } : {})"), 'calendar uses the existing content list and refresh API');
assert.ok(page.includes('contentApi.create({') && page.includes('contentApi.update(id, payload)') && page.includes('contentApi.remove(selected.id)'), 'create, update and delete reuse existing API endpoints');
for (const control of ['Add Row', 'Delete Selected Row', 'Refresh', 'Search ID, client, platform, topic']) {
  assert.ok(page.includes(control), `toolbar includes ${control}`);
}
assert.ok(page.includes('record.id, record.clientName, record.platform, record.topic'), 'search covers ID, client, platform and topic');
assert.ok(page.includes('String.fromCharCode(65 + index)'), 'headers display A through E');
assert.ok(page.includes('rowIndex + 2'), 'row numbers are displayed');
assert.ok(page.includes("'Content Date': 'contentDate', Client: 'clientName', Platform: 'platform', Topic: 'topic'") && page.includes("header === 'Content Date' ? 'date' : 'text'"), 'date uses a date input and the other editable columns use free-text inputs');
assert.ok(page.includes('if (editable && state !== \'saving\' && state !== \'retrying\') setEditingCell'), 'a single click opens an authorized editable cell');
assert.ok(!page.includes('onDoubleClick') && page.includes('clientName: changed.clientName'), 'typed client names save through the content API without dropdowns');
assert.ok(page.includes("type={header === 'Content Date' ? 'date' : 'text'}") && page.includes('`${match[3]}-${match[2]}-${match[1]}`'), 'dates edit as date values and display DD-MM-YYYY');
assert.ok(page.includes("event.key === 'Enter' || event.key === 'F2'") && page.includes('onBlur='), 'cells save on Enter and blur');
assert.ok(page.includes('ArrowUp') && page.includes('ArrowRight') && page.includes("event.key === 'Tab'"), 'grid supports keyboard navigation');
assert.ok(page.includes('onCopy=') && page.includes('onPaste='), 'cell values can be copied and pasted');
assert.ok(page.includes("'Saving…'") && page.includes("'Retrying…'") && page.includes("'Saved'") && page.includes("'Save failed"), 'save lifecycle states are shown');
assert.ok(page.includes('window.confirm') && page.includes('Discard unsaved cell changes'), 'refresh and delete guard unsaved edits');
assert.ok(page.includes("syncStatus === 'stale'") && page.includes('syncWarning') && page.includes('Sync failed — showing saved CRM data'), 'sheet sync failures are visible while saved rows remain rendered');
assert.ok(page.includes('result.headers.length !== SHEET_HEADERS.length'), 'page refuses an unexpected sheet schema');
assert.ok(service.includes("const SHEET_HEADERS = ['ID', 'Content Date', 'Client', 'Platform', 'Topic']"), 'backend validates the same five headers');
assert.ok(service.includes('validateSheetRows(rows, spreadsheet.headers)') && service.includes('SHEET_DATA_INVALID'), 'the complete sheet is validated before mirror writes');
assert.ok(service.includes("syncStatus: 'stale'") && service.includes('last successfully synchronized CRM records'), 'the backend returns a database fallback when synchronization fails');
assert.ok(service.includes('clientId: sheetClient?.id ?? null') && service.includes('contentType: data.contentType !== undefined'), 'CRM relationships and workflow fields remain in the mirror');
assert.ok(sheet.includes("'ID',\n  'Content Date',\n  'Client',\n  'Platform',\n  'Topic',"), 'Apps Script uses exactly the five headers');
assert.ok(utils.includes("var DATE_FIELDS = ['contentDate']") && !utils.includes("record.createdAt ="), 'Apps Script row records contain only five-column data');
assert.ok(!sheet.includes('migrateContentCalendarToFiveColumns') && !sheet.includes('legacyHeaders') && !sheet.includes('deleteColumns('), 'Apps Script has no obsolete migration path that rewrites or removes calendar columns');
assert.ok(styles.includes('.content-sheet-grid thead th { position: sticky; top: 0') && styles.includes('.content-sheet-row-number { position: sticky !important; left: 0'), 'header and row numbers remain fixed while scrolling');
assert.ok(styles.includes('.content-sheet-resizer') && styles.includes('cursor: col-resize') && styles.includes('.content-sheet-cell-editor'), 'grid includes column resizing and in-cell editors');
console.log('[Content calendar] five-column sheet contract, inline saves, non-destructive schema handling and grid controls verified');
