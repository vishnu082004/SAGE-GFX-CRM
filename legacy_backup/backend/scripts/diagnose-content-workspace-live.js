// Live, reversible workspace CRUD check. Run from backend/ only after deploying
// the updated Apps Script version. It adds uniquely named probe rows/column,
// verifies persistence, then removes only those probe records.
const crypto = require('crypto');
const sheet = require('../src/integrations/googleSheets/contentSheetClient');

const department = process.env.CONTENT_WORKSPACE_TEST_DEPARTMENT || 'SEO';
const probe = `codex-test-${crypto.randomUUID()}`;
const probe2 = `${probe}-row2`;
const probeColumn = `codex_probe_${Date.now()}`;
const completed = [];

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function main() {
  let current = null;
  let firstRowAdded = false;
  let secondRowAdded = false;
  let columnAdded = false;
  try {
    current = await sheet.workspaceList(department);
    const originalRows = JSON.stringify(current.rows);
    const originalColumns = JSON.stringify(current.columns);
    const today = new Date().toISOString().slice(0, 10);

    current = await sheet.workspaceAddRow({ department, expectedVersion: current.version, row: { id: probe, cells: {
      channel: 'Instagram', day: '', status: 'Planned', date: today, time: '10:30', postType: 'Educational',
      copy: 'Live integration probe', visualDriveLink: '', assetLink: '',
    } } });
    firstRowAdded = true;
    completed.push('workspaceAddRow');

    current = await sheet.workspaceUpdateCell({ department, expectedVersion: current.version, rowId: probe, columnId: 'copy', value: 'Live cell edit verified' });
    assert(current.rows.find((row) => row.id === probe)?.cells.copy === 'Live cell edit verified', 'Cell edit was not returned by Apps Script');
    completed.push('workspaceUpdateCell');
    current = await sheet.workspaceGet(department);
    assert(current.rows.find((row) => row.id === probe)?.cells.copy === 'Live cell edit verified', 'Refresh did not retain the edited cell');
    completed.push('workspaceGet refresh');

    current = await sheet.workspaceAddColumn({ department, expectedVersion: current.version, column: { id: probeColumn, name: 'Codex Probe', type: 'text' } });
    columnAdded = true;
    assert(current.columns.some((column) => column.id === probeColumn), 'Added column is missing');
    completed.push('workspaceAddColumn');

    current = await sheet.workspaceUpdateHeader({ department, expectedVersion: current.version, columnId: probeColumn, name: 'Codex Probe Renamed' });
    assert(current.columns.find((column) => column.id === probeColumn)?.name === 'Codex Probe Renamed', 'Header rename was not saved');
    completed.push('workspaceUpdateHeader');

    current = await sheet.workspaceAddRow({ department, expectedVersion: current.version, row: { id: probe2, cells: { date: today, status: 'Planned', copy: 'Delete probe' } } });
    secondRowAdded = true;
    current = await sheet.workspaceDeleteRow({ department, expectedVersion: current.version, rowId: probe2 });
    secondRowAdded = false;
    assert(!current.rows.some((row) => row.id === probe2), 'Selected row was not deleted');
    completed.push('workspaceDeleteRow');

    const snapshotRows = current.rows.map((row) => row.id === probe ? { ...row, cells: { ...row.cells, copy: 'Save Changes snapshot verified' } } : row);
    current = await sheet.workspaceSave({ department, expectedVersion: current.version, columns: current.columns, rows: snapshotRows });
    current = await sheet.workspaceList(department);
    assert(current.rows.find((row) => row.id === probe)?.cells.copy === 'Save Changes snapshot verified', 'Save Changes snapshot did not persist');
    completed.push('workspaceSave + workspaceList refresh');

    current = await sheet.workspaceDeleteRow({ department, expectedVersion: current.version, rowId: probe });
    firstRowAdded = false;
    current = await sheet.workspaceDeleteColumn({ department, expectedVersion: current.version, columnId: probeColumn });
    columnAdded = false;
    completed.push('workspaceDeleteColumn');

    current = await sheet.workspaceGet(department);
    assert(JSON.stringify(current.rows) === originalRows, 'Pre-existing department rows changed during the probe');
    assert(JSON.stringify(current.columns) === originalColumns, 'Pre-existing department columns changed during the probe');
    completed.push('cleanup and preservation check');
    console.log(JSON.stringify({ ok: true, department, actions: completed }));
  } catch (error) {
    console.error(JSON.stringify({ ok: false, department, actionsCompleted: completed, errorCode: error.code || 'WORKSPACE_TEST_FAILED', message: error.message }));
    process.exitCode = 1;
  } finally {
    // Clean up only IDs created by this run. Never restore or rewrite a full
    // sheet snapshot during cleanup, which could overwrite a concurrent edit.
    try {
      if (firstRowAdded || secondRowAdded || columnAdded) {
        let latest = await sheet.workspaceList(department);
        for (const id of [probe2, probe]) {
          if (latest.rows.some((row) => row.id === id)) {
            latest = await sheet.workspaceDeleteRow({ department, expectedVersion: latest.version, rowId: id });
          }
        }
        if (latest.columns.some((column) => column.id === probeColumn)) {
          latest = await sheet.workspaceDeleteColumn({ department, expectedVersion: latest.version, columnId: probeColumn });
        }
      }
    } catch (cleanupError) {
      console.error(JSON.stringify({ ok: false, department, action: 'cleanup', errorCode: cleanupError.code || 'CLEANUP_FAILED', message: cleanupError.message }));
      process.exitCode = 1;
    }
  }
}

main().catch((error) => {
  console.error(JSON.stringify({ ok: false, department, errorCode: error.code || 'WORKSPACE_TEST_FAILED', message: error.message }));
  process.exitCode = 1;
});
