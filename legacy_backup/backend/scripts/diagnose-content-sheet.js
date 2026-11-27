// Safe, read-only Google Sheets verification. Loads credentials from backend/.env
// but prints only sheet metadata and aggregate counts.
const sheet = require('../src/integrations/googleSheets/contentSheetClient');

async function run(action, operation) {
  try {
    return { ok: true, data: await operation() };
  } catch (error) {
    console.log(JSON.stringify({ action, ok: false, errorCode: error.code || 'UNKNOWN', httpStatus: error.status || null }));
    return { ok: false };
  }
}

(async () => {
  const ping = await run('ping', () => sheet.ping());
  if (ping.ok) {
    console.log(JSON.stringify({
      action: 'ping',
      ok: true,
      sheet: ping.data.sheet,
      headerCount: Array.isArray(ping.data.headers) ? ping.data.headers.length : null,
      hasDepartment: Array.isArray(ping.data.headers) && ping.data.headers.includes('Department'),
    }));
  }

  const listed = await run('list', () => sheet.list({ fresh: true }));
  if (listed.ok) {
    const rows = listed.data;
    const departmentCounts = {};
    for (const row of rows) {
      const department = row.department || 'Unassigned';
      departmentCounts[department] = (departmentCounts[department] || 0) + 1;
    }
    console.log(JSON.stringify({
      action: 'list',
      ok: true,
      returnedRecordCount: rows.length,
      november2026RecordCount: rows.filter((row) => String(row.contentDate || '').slice(0, 7) === '2026-11').length,
      departmentCounts,
    }));
  }

  if (!ping.ok || !listed.ok) process.exitCode = 1;
})().catch((error) => {
  console.log(JSON.stringify({ action: 'diagnostic', ok: false, errorCode: error.code || 'UNKNOWN' }));
  process.exitCode = 1;
});
