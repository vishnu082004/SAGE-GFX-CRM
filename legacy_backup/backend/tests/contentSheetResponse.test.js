/**
 * Focused integration test for the Apps Script POST -> 302 -> JSON GET flow.
 * Run with: npm run test:content-sheet-response
 */
const crypto = require('crypto');
const { createEmulator } = require('./support/appsScriptEmulator');

const secret = crypto.randomBytes(32).toString('hex');
process.env.GOOGLE_APPS_SCRIPT_SECRET = secret;
process.env.GOOGLE_APPS_SCRIPT_TIMEOUT_MS = '5000';
process.env.CONTENT_SHEET_CACHE_MS = '0';

(async () => {
  const emulator = createEmulator({ secret });
  emulator.addRawSheet('Content Calendar', [[
    'ID', 'Content Date', 'Client', 'Platform', 'Topic',
  ]]);
  const url = await emulator.start();
  process.env.GOOGLE_APPS_SCRIPT_URL = url;

  const realFetch = global.fetch;
  const realWarn = console.warn;
  const responses = [];
  const structuredLogs = [];
  console.warn = (prefix, line) => {
    if (prefix === '[content-sheet]') structuredLogs.push(JSON.parse(line));
    realWarn(prefix, line);
  };
  global.fetch = async (...args) => {
    const response = await realFetch(...args);
    const location = response.headers.get('location');
    let json = null;
    if (response.status === 200 && response.headers.get('content-type')?.includes('application/json')) {
      try { json = await response.clone().json(); } catch { /* response client validates malformed JSON */ }
    }
    responses.push({
      method: args[1]?.method,
      status: response.status,
      locationHost: location ? new URL(location, String(args[0])).hostname : null,
      contentType: response.headers.get('content-type')?.split(';')[0] || null,
      appsScriptOk: typeof json?.ok === 'boolean' ? json.ok : null,
      dataIsArray: Array.isArray(json?.data),
      returnedRecordCount: Array.isArray(json?.data) ? json.data.length : null,
    });
    return response;
  };

  try {
    const sheet = require('../src/integrations/googleSheets/contentSheetClient');
    const result = await sheet.ping();
    const [post, redirectedGet] = responses;
    const checks = [
      ['initial request is POST and Apps Script returns redirect', post?.method === 'POST' && post.status === 302],
      ['redirect destination is followed with GET', redirectedGet?.method === 'GET' && redirectedGet.status === 200],
      ['redirect response is typed as JSON', redirectedGet?.contentType === 'application/json'],
      ['client parses and returns the Apps Script JSON data', result?.pong === true && result?.sheet === 'Content Calendar'],
    ];
    const emptyList = await sheet.list({ fresh: true });
    const emptyEnvelope = responses[3];
    checks.push(
      ['successful list uses { ok: true, data: [] } for an empty sheet', Array.isArray(emptyList) && emptyList.length === 0 && emptyEnvelope?.appsScriptOk === true && emptyEnvelope.dataIsArray && emptyEnvelope.returnedRecordCount === 0]
    );
    const requestId = '8b69d69a-74c9-4fb8-8a66-dcc255901fd1';
    const created = await sheet.create({ contentDate: '2026-11-16', client: 'Sage GFX', platform: 'Instagram', topic: 'Response test row' }, requestId);
    const retried = await sheet.create({ contentDate: '2026-11-16', client: 'Sage GFX', platform: 'Instagram', topic: 'Should not duplicate' }, requestId);
    const listed = await sheet.list({ fresh: true });
    checks.push(
      ['list returns the inserted row as a JSON array', listed.length === 1 && listed[0].topic === 'Response test row' && responses.at(-1)?.returnedRecordCount === 1]
    );
    checks.push(['a retried create request returns the original row without creating a duplicate', created.id === retried.id && retried.topic === 'Response test row' && listed.length === 1]);

    emulator.setMode('sheet');
    let sheetError;
    try { await sheet.workspaceList('SEO'); } catch (error) { sheetError = error; }
    const failureLog = structuredLogs.at(-1);
    checks.push(
      ['Apps Script HTTP 200 error envelope preserves native Sheets details and structured status without logging credentials',
        sheetError?.code === 'SHEET_ERROR'
        && sheetError.message === 'Service Spreadsheets failed while accessing document'
        && failureLog?.action === 'workspaceList'
        && failureLog?.httpStatus === 200
        && failureLog?.appsScriptResponseStatus === 'error'
        && failureLog?.errorCode === 'SHEET_ERROR'
        && failureLog?.errorMessage === sheetError.message
        && failureLog?.department === 'SEO'
        && !JSON.stringify(failureLog).includes(secret)]
    );
    let failures = 0;
    for (const [description, passed] of checks) {
      console.log(`${passed ? 'PASS' : 'FAIL'} - ${description}`);
      if (!passed) failures += 1;
    }
    process.exitCode = failures ? 1 : 0;
  } catch (error) {
    console.error('FAIL - Apps Script POST response handling:', error.code || error.name);
    process.exitCode = 1;
  } finally {
    global.fetch = realFetch;
    console.warn = realWarn;
    await emulator.stop();
  }
})();
