const crypto = require('crypto');
const { createEmulator } = require('./support/appsScriptEmulator');

const secret = crypto.randomBytes(32).toString('hex');
process.env.GOOGLE_APPS_SCRIPT_SECRET = secret;
process.env.GOOGLE_APPS_SCRIPT_TIMEOUT_MS = '5000';
process.env.CONTENT_SHEET_CACHE_MS = '0';

(async () => {
  const emulator = createEmulator({ secret });
  const legacyHeaders = ['ID', 'Content Date', 'Client', 'Platform', 'Topic'];
  emulator.addRawSheet('Content Calendar', [legacyHeaders, [7, '2026-11-01', 'Existing CRM client', 'Website', 'Legacy record']]);
  const legacyVideoSheet = emulator.addRawSheet('Video Editing', [['ID', 'Legacy data'], ['legacy-video-row', 'Keep this row']]);
  const url = await emulator.start();
  process.env.GOOGLE_APPS_SCRIPT_URL = url;
  const sheet = require('../src/integrations/googleSheets/contentSheetClient');
  const service = require('../src/services/contentWorkspace.service');
  let failures = 0;
  const check = (name, passed) => { console.log(`${passed ? 'PASS' : 'FAIL'} - ${name}`); if (!passed) failures += 1; };

  try {
    const admin = { id: 1, role: { name: 'Admin' }, department: { name: 'SEO' } };
    const employee = { id: 2, role: { name: 'Employee' }, department: { name: 'SEO' } };
    const expectedColumns = ['Channel', 'Day', 'Status', 'Date', 'Time', 'Post Topic/Type', 'Copy', 'Visual Drive Link', 'Link to Assets'];
    const all = await service.list(admin, 'All Departments');
    check('creates only absent department tabs with the 9 requested headers and no demo rows',
      Object.keys(all.workspaces).length === 3 && Object.values(all.workspaces).every((workspace) => workspace.columns.map((column) => column.name).join('|') === expectedColumns.join('|') && workspace.rows.length === 0)
      && ['SMM', 'Graphic Design', 'Video & Reel Editing'].every((name) => emulator.sheetByName(name).getLastRow() === 1));
    check('legacy Content Calendar data and the unrelated Video Editing tab remain unchanged',
      emulator.sheet().rows[1][2] === 'Existing CRM client' && legacyVideoSheet.rows[1][1] === 'Keep this row');

    const again = await service.list(admin, 'All Departments');
    check('refresh does not duplicate department tabs, headers, or data',
      Object.values(again.workspaces).every((workspace) => workspace.rows.length === 0 && emulator.sheetByName(workspace.department).getLastRow() === 1));

    let workspace = await sheet.workspaceGet('Graphic Design');
    workspace = await sheet.workspaceAddRow({ department: workspace.department, expectedVersion: workspace.version,
      row: { id: 'test-row-one', cells: { channel: 'Instagram', date: '2026-11-16', status: 'Planned', time: '09:30', copy: 'Before edit' } } });
    check('workspaceAddRow persists a row', workspace.rows.length === 1 && workspace.rows[0].id === 'test-row-one');

    workspace = await sheet.workspaceUpdateCell({ department: workspace.department, expectedVersion: workspace.version,
      rowId: 'test-row-one', columnId: 'copy', value: 'Saved through updateCell' });
    check('workspaceUpdateCell persists the cell value', workspace.rows[0].cells.copy === 'Saved through updateCell');

    workspace = await sheet.workspaceAddRow({ department: workspace.department, expectedVersion: workspace.version,
      row: { id: 'test-row-two', cells: { date: '2026-11-23', status: 'Planned' } } });
    workspace = await sheet.workspaceAddColumn({ department: workspace.department, expectedVersion: workspace.version,
      column: { id: 'referenceLink', name: 'Reference Link', type: 'url' } });
    check('workspaceAddColumn adds a sheet header and blank cells', workspace.columns.length === 10 && workspace.columns[9].name === 'Reference Link');

    workspace = await sheet.workspaceUpdateHeader({ department: workspace.department, expectedVersion: workspace.version,
      columnId: 'referenceLink', name: 'Campaign Link' });
    check('workspaceUpdateHeader renames the existing header', workspace.columns[9].name === 'Campaign Link');

    workspace = await sheet.workspaceDeleteRow({ department: workspace.department, expectedVersion: workspace.version, rowId: 'test-row-two' });
    workspace = await sheet.workspaceDeleteColumn({ department: workspace.department, expectedVersion: workspace.version, columnId: 'referenceLink' });
    check('workspaceDeleteRow and workspaceDeleteColumn remove only the selected data', workspace.rows.length === 1 && workspace.columns.length === 9 && workspace.rows[0].cells.copy === 'Saved through updateCell');

    const refreshed = await sheet.workspaceList('Graphic Design');
    check('refresh reads the actual saved cell and schema from the department sheet', refreshed.rows.length === 1 && refreshed.rows[0].cells.copy === 'Saved through updateCell' && refreshed.columns.length === 9);

    workspace = await sheet.workspaceSave({ department: refreshed.department, expectedVersion: refreshed.version,
      columns: refreshed.columns, rows: refreshed.rows.map((row) => ({ ...row, cells: { ...row.cells, copy: 'Saved Changes snapshot' } })) });
    const savedRefresh = await sheet.workspaceGet('Graphic Design');
    check('workspaceSave and workspaceGet preserve Save Changes and Refresh behavior', workspace.rows[0].cells.copy === 'Saved Changes snapshot' && savedRefresh.rows[0].cells.copy === 'Saved Changes snapshot');

    const smm = await sheet.workspaceList('SMM');
    check('department worksheets remain independent', smm.rows.length === 0 && savedRefresh.rows.length === 1 && smm.department !== savedRefresh.department);

    workspace = await sheet.workspaceDeleteRow({ department: savedRefresh.department, expectedVersion: savedRefresh.version, rowId: 'test-row-one' });
    const emptyAgain = await sheet.workspaceList('Graphic Design');
    check('deleting the final row does not reseed sample data on refresh', workspace.rows.length === 0 && emptyAgain.rows.length === 0 && emulator.sheetByName('Graphic Design').getLastRow() === 1);

    const legacyPing = await sheet.ping();
    const legacyRecords = await sheet.list({ fresh: true });
    check('five-column Content Calendar remains untouched by department workspace operations', legacyPing.pong && legacyPing.headers.length === 5 && legacyRecords[0].id === 7 && emulator.sheet().rows[0].length === 5);

    let forbidden = false;
    try { await service.save(employee, { department: 'SEO', expectedVersion: 1, columns: [], rows: [] }); } catch (error) { forbidden = error.status === 403; }
    check('backend continues to restrict workspace writes to Admins', forbidden);

    emulator.reset();
    const persistedColumns = [
      { id: 'channel', name: 'Channel', type: 'dropdown', options: ['Instagram', 'Facebook'] },
      { id: 'day', name: 'Day', type: 'text', readOnly: true },
      { id: 'status', name: 'Status', type: 'dropdown', options: ['Planned'] },
      { id: 'date', name: 'Date', type: 'date' },
      { id: 'time', name: 'Time', type: 'time' },
      { id: 'postType', name: 'Post Topic/Type', type: 'text' },
      { id: 'copy', name: 'Copy', type: 'text' },
      { id: 'visualDriveLink', name: 'Visual Drive Link', type: 'url' },
      { id: 'assetLink', name: 'Link to Assets', type: 'url' },
    ];
    const beforeHeaders = ['ID', ...persistedColumns.map((column) => column.name)];
    const persisted = emulator.addRawSheet('SEO', [beforeHeaders, ['saved-row', 'Instagram', 'Monday', 'Planned', '2026-11-16', '09:30', 'Educational', 'Keep this content', '', '']]);
    emulator.addRawSheet('Content Workspace Metadata', [['Department', 'Columns JSON', 'Version'], ['SEO', JSON.stringify(persistedColumns), 7]]);
    const beforeSnapshot = JSON.stringify(persisted.rows);
    const existingWorkspace = await sheet.workspaceList('SEO');
    const existingAgain = await sheet.workspaceList('SEO');
    check('a recognized existing worksheet is read repeatedly without rewriting its headers or rows',
      existingWorkspace.version === 7 && existingWorkspace.rows[0].id === 'saved-row' && existingWorkspace.rows[0].cells.copy === 'Keep this content'
      && existingAgain.rows.length === 1 && JSON.stringify(persisted.rows) === beforeSnapshot);

    emulator.reset();
    const unsupported = emulator.addRawSheet('SEO', [['ID', 'Unrecognized data'], ['keep-id', 'keep-value']]);
    let rejectedExistingLayout = false;
    try { await sheet.workspaceList('SEO'); } catch (error) { rejectedExistingLayout = error.code === 'SHEET_WORKSPACE_INVALID'; }
    check('an unrecognized existing department tab is rejected without migration or data loss', rejectedExistingLayout && unsupported.rows[0][1] === 'Unrecognized data' && unsupported.rows[1][1] === 'keep-value');

    const unknown = emulator.call({ secret, action: 'workspaceNotImplemented' });
    check('unknown Apps Script actions return the documented JSON error envelope', unknown.ok === false && unknown.error.code === 'BAD_REQUEST' && /Unknown action/.test(unknown.error.message));
  } catch (error) {
    console.error('FAIL - workspace integration threw:', error.code || error.name, error.message);
    failures += 1;
  } finally {
    await emulator.stop();
  }
  console.log(`\n================  ${17 - failures} passed, ${failures} failed  ================`);
  process.exitCode = failures ? 1 : 0;
})();
