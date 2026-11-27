/**
 * Phase 10 (Content Calendar integration) + Phase 11 (SMM workflow) tests.
 *
 *   npm run test:content
 *
 * Runs its own backend on port 5057 wired to the Apps Script emulator, which
 * executes the real google-apps-script/content-calendar/*.gs code. A second
 * backend on 5059 has no Apps Script configured. The developer's own server on
 * 5000 is not touched.
 */
const { PrismaClient } = require('@prisma/client');
const { purgeActivityLogs } = require('./support/purgeActivity');
const bcrypt = require('bcryptjs');
const { createEmulator, ID_BASE } = require('./support/appsScriptEmulator');

// Emulated sheet IDs live above ID_BASE; ID(1) is the first one issued.
const ID = (n) => ID_BASE + n;
const { startBackend } = require('./support/backendProcess');

const prisma = new PrismaClient();
const SECRET = 'emulator-secret-4f1c9a-0123456789abcdef';
const P = 'zzc_';

let BASE;
let passed = 0;
let failed = 0;
const check = (cond, m, extra) => {
  if (cond) { passed++; console.log('  PASS -', m); }
  else { failed++; console.log('  FAIL -', m, extra !== undefined ? ':: ' + JSON.stringify(extra).slice(0, 500) : ''); }
};

async function call(method, path, { token, body, base = BASE } = {}) {
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(base + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* empty */ }
  return { status: res.status, body: json, data: json?.data, text };
}

/** A calendar date `offset` days from TODAY IN THE BUSINESS TIMEZONE (what the API uses). */
const businessToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
const iso = (offset) => new Date(Date.parse(`${businessToday()}T00:00:00Z`) + offset * 86400000).toISOString().slice(0, 10);
/** Smallest offset >= min whose "final − 2 days" is not a Sunday, so no off-day adjustment applies. */
const plainFinalOffset = (min) => {
  let n = min;
  while (new Date(`${iso(n - 2)}T00:00:00Z`).getUTCDay() === 0) n += 1;
  return n;
};

async function user(username, department, role = 'employee') {
  const r = await prisma.role.findUniqueOrThrow({ where: { name: role } });
  const dept = department ? await prisma.department.findUniqueOrThrow({ where: { name: department } }) : null;
  return prisma.user.create({
    data: {
      name: `ZZC ${username}`, username: P + username, email: `${P}${username}@sage.local`,
      passwordHash: await bcrypt.hash('Cnt@12345', 12), roleId: r.id, departmentId: dept?.id ?? null,
    },
  });
}

const login = async (identifier, password = 'Cnt@12345') =>
  (await call('POST', '/auth/login', { body: { identifier, password } })).data?.token;


async function cleanup() {
  const users = await prisma.user.findMany({ where: { username: { startsWith: P } }, select: { id: true } });
  const ids = users.map((u) => u.id);
  // Only mirrors of EMULATED rows (IDs above ID_BASE). Mirrors of the real
  // sheet can be synced by the dev server at any moment and must never be touched.
  await prisma.content.deleteMany({ where: { sheetRowId: { gt: ID_BASE } } });
  const tasks = await prisma.task.findMany({ where: { OR: [{ assigneeId: { in: ids } }, { createdById: { in: ids } }, { title: { contains: 'ZZC' } }] }, select: { id: true } });
  const taskIds = tasks.map((t) => t.id);
  await prisma.task.updateMany({ where: { parentTaskId: { in: taskIds } }, data: { parentTaskId: null } });
  await prisma.task.deleteMany({ where: { id: { in: taskIds } } });
  await purgeActivityLogs(prisma, { where: { OR: [{ userId: { in: ids } }, { entityType: 'content' }] , description: { contains: 'ZZC' } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
  await prisma.client.deleteMany({ where: { name: { startsWith: 'ZZC' } } });
}

(async () => {
  await cleanup();

  const emu = createEmulator({ secret: SECRET });
  const scriptUrl = await emu.start();
  const backend = await startBackend({
    port: 5057,
    env: { GOOGLE_APPS_SCRIPT_URL: scriptUrl, GOOGLE_APPS_SCRIPT_SECRET: SECRET, CONTENT_SHEET_CACHE_MS: '0', CONTENT_SHEET_REFRESH_MS: '0', GOOGLE_APPS_SCRIPT_TIMEOUT_MS: '1500' },
  });
  const unconfigured = await startBackend({ port: 5059, env: { GOOGLE_APPS_SCRIPT_URL: '', GOOGLE_APPS_SCRIPT_SECRET: '' } });
  BASE = backend.base;

  try {
    const A = await login(process.env.SEED_ADMIN_USERNAME || 'admin', process.env.SEED_ADMIN_PASSWORD);
    const smmUser = await user('smm', 'SMM');
    const contentAdmin = await user('content_admin', 'SMM', 'admin');
    const designerUser = await user('designer', 'Graphic Design');
    const otherUser = await user('webdev', 'Web Development');
    const S = await login(P + 'content_admin');
    const E = await login(P + 'smm');
    const D = await login(P + 'designer');
    const O = await login(P + 'webdev');
    const client = await prisma.client.create({ data: { name: 'ZZC Bakery' } });
    const client2 = await prisma.client.create({ data: { name: 'ZZC Gym' } });

    const base = (extra = {}) => ({ contentDate: iso(5), clientId: client.id, department: 'SMM', platform: 'Instagram', topic: 'ZZC Weekend offer', ...extra });
    const secretLeaks = (r) => r.text.includes(SECRET) || r.text.includes(scriptUrl) || r.text.includes('127.0.0.1');

    // =======================================================================
    console.log('\n=== PHASE 10 — CONTENT CALENDAR INTEGRATION ===');
    // =======================================================================

    console.log('\n[10.1] Sheet diagnostics and existing structure');
    check(emu.sheet() === null, 'fresh deployment: the "Content Calendar" tab does not exist yet');
    check(emu.call({ secret: SECRET, action: 'ping' }).error?.code === 'SHEET_NOT_FOUND', 'ping reports a missing tab without creating one');
    const empty = await call('GET', '/content', { token: A });
    check(empty.status === 200 && empty.data.syncStatus === 'stale' && /last successfully synchronized CRM records/.test(empty.data.syncWarning),
      'a missing sheet serves saved CRM mirrors with a clear stale-data warning', empty.body);
    const missingTabHealth = await call('GET', '/health/google-sheets', { token: A });
    check(missingTabHealth.status === 503 && missingTabHealth.data.code === 'NOT_FOUND', 'backend ping follows the Apps Script redirect and reports the script error code');
    const headers = ['ID', 'Content Date', 'Client', 'Platform', 'Topic'];
    emu.addRawSheet('Content Calendar', [headers]);
    check(emu.sheet()?.rows[0]?.[0] === 'ID' && emu.sheet().rows[0].length === 5, 'integration fixture uses the exact five-column header row');
    const pingHealth = await call('GET', '/health/google-sheets', { token: A });
    check(pingHealth.status === 200 && pingHealth.data.code === 'CONNECTION_SUCCESS' && pingHealth.data.spreadsheet.headers.length === 5, 'successful ping response body is read and validated through the redirect');
    const deptList = await call('GET', '/departments', { token: A });
    check(JSON.stringify(deptList.data.departments.map((d) => d.name)) === JSON.stringify(['SMM', 'SEO', 'Web Development', 'Designing', 'Cinematographer']), 'department options are exactly the five canonical names in requested order', deptList.data?.departments?.map((d) => d.name));
    check((await call('GET', '/content', { token: D })).status === 200, 'Designing users retain Content Calendar API access');
    check((await call('GET', '/content', { token: O })).status === 403, 'Web Development users are denied Content Calendar API access');
    check((await call('GET', '/tasks?mine=true', { token: O })).status === 200, 'Web Development users retain Task Management API access');
    const badSheet = createEmulator({ secret: SECRET });
    badSheet.addRawSheet('Content Calendar', [['Topic', 'ID'], ['x', 1]]);
    check(badSheet.call({ secret: SECRET, action: 'list' }).error?.code === 'SHEET_INVALID', 'a sheet whose first column is not "ID" is refused, not guessed at');

    console.log('\n[10.2] Create');
    const c1 = await call('POST', '/content', { token: A, body: base({ caption: 'Fresh bread every Saturday', contentType: 'Reel', finalDeadline: iso(10) }) });
    check(c1.status === 201 && c1.data.item.id === ID(1), 'create returns 201 with the first sheet ID', c1.body);
    const row1 = emu.sheet().rows[1];
    check(row1[0] === ID(1) && row1[4] === 'ZZC Weekend offer' && row1[2] === 'ZZC Bakery', 'row written to the sheet: ID, topic, client name');
    check(row1.length === 5 && c1.data.item.department === 'SMM', 'department and workflow data remain in the CRM mirror while the Sheet has exactly five columns');
    const m1 = await prisma.content.findUnique({ where: { sheetRowId: ID(1) } });
    check(m1 && m1.clientId === client.id && m1.status === 'planning', 'database mirror created and linked to the client');
    check(c1.data.item.contentDate === iso(5), 'date survives the Sheets date conversion unchanged (no timezone shift)', c1.data.item.contentDate);

    for (const [label, body] of [
      ['missing topic', base({ topic: undefined })],
      ['invalid department', base({ department: 'Accounting' })],
      ['bad date', base({ contentDate: '20/09/2026' })],
      ['unknown client', base({ clientId: 999999 })],
      ['impossible calendar date', base({ finalDeadline: '2026-02-30' })],
    ]) {
      const r = await call('POST', '/content', { token: A, body });
      check(r.status === 400, `create with ${label} -> 400`, r.body);
    }
    check(emu.sheet().rows.length === 2, 'rejected creates never reached the sheet');

    console.log('\n[10.3] Auto-ID');
    const c2 = await call('POST', '/content', { token: A, body: base({ topic: 'ZZC Second' }) });
    const c3 = await call('POST', '/content', { token: A, body: base({ topic: 'ZZC Third' }) });
    check(c2.data.item.id === ID(2) && c3.data.item.id === ID(3), 'sequential IDs (2nd and 3rd)');
    await call('DELETE', `/content/${ID(3)}`, { token: A });
    const c4 = await call('POST', '/content', { token: A, body: base({ topic: 'ZZC Fourth' }) });
    check(c4.data.item.id === ID(4), 'after deleting the newest row, its ID is not reused — the next one follows it', c4.data?.item?.id);
    const burst = await Promise.all([1, 2, 3, 4, 5].map((n) => call('POST', '/content', { token: A, body: base({ topic: `ZZC Burst ${n}` }) })));
    const burstIds = burst.map((r) => r.data?.item?.id).sort((a, b) => a - b);
    check(JSON.stringify(burstIds) === JSON.stringify([5, 6, 7, 8, 9].map(ID)), '5 concurrent creates get unique sequential IDs (5th–9th)', burstIds);
    check(emu.property('CONTENT_LAST_ID') === String(ID(9)), 'high-water mark stored in script properties');
    const direct = emu.call({ secret: SECRET, action: 'create', record: { topic: 'ZZC injected', id: 500 } });
    check(direct.data.id === ID(10), 'a caller-supplied id is ignored; the script assigns the next ID', direct.data);
    emu.call({ secret: SECRET, action: 'delete', id: ID(10) });
    check(emu.sheet().rows[0].length === 5 && JSON.stringify(emu.sheet().rows[0]) === JSON.stringify(headers), 'Apps Script uses the exact five-column contract');

    console.log('\n[10.4] Read');
    const listAll = await call('GET', '/content', { token: A });
    check(listAll.data.items.length === 8, 'list returns the 8 live rows', listAll.data.items.length);
    check(listAll.data.sheet === 'Content Calendar' && listAll.data.headers.length === 5 && listAll.data.items[0].sheetRecord?.id,
      'list response includes live headers and the original sheet record for the grid', { sheet: listAll.data.sheet, headers: listAll.data.headers.length });
    const countBeforeRepeatedRefresh = await prisma.content.count();
    const repeatedRefreshes = await Promise.all([1, 2, 3].map(() => call('GET', '/content?refresh=true', { token: A })));
    check(repeatedRefreshes.every((result) => result.status === 200 && result.data.syncStatus === 'success')
      && await prisma.content.count() === countBeforeRepeatedRefresh,
    'repeated concurrent refreshes synchronize successfully without inserting duplicate mirrors');

    const mirrorCountBeforeBadSheet = await prisma.content.count();
    const sheetRowTwo = emu.sheet().rows.find((row) => row[0] === ID(2));
    const savedIdTwo = sheetRowTwo[0];
    sheetRowTwo[0] = ID(1);
    const duplicateRead = await call('GET', '/content?refresh=true', { token: A });
    sheetRowTwo[0] = savedIdTwo;
    check(duplicateRead.status === 200 && duplicateRead.data.syncStatus === 'stale'
      && duplicateRead.data.items.filter((item) => item.id === ID(2)).length === 1
      && await prisma.content.count() === mirrorCountBeforeBadSheet,
    'duplicate sheet IDs are rejected before writes and CRM mirrors remain visible', duplicateRead.body);

    const sheetRowFour = emu.sheet().rows.find((row) => row[0] === ID(4));
    const savedDateFour = sheetRowFour[1];
    const mirrorFourBeforeBadDate = await prisma.content.findUnique({ where: { sheetRowId: ID(4) }, select: { contentDate: true } });
    sheetRowFour[1] = '31.02.26';
    const invalidDateRead = await call('GET', '/content?refresh=true', { token: A });
    sheetRowFour[1] = savedDateFour;
    const mirrorFourAfterBadDate = await prisma.content.findUnique({ where: { sheetRowId: ID(4) }, select: { contentDate: true } });
    check(invalidDateRead.status === 200 && invalidDateRead.data.syncStatus === 'stale'
      && mirrorFourAfterBadDate.contentDate.getTime() === mirrorFourBeforeBadDate.contentDate.getTime(),
    'invalid spreadsheet dates do not overwrite the saved mirror', invalidDateRead.body);

    const detail = await call('GET', `/content/${ID(1)}`, { token: A });
    const it = detail.data?.item;
    check(it?.topic === 'ZZC Weekend offer' && it.caption === 'Fresh bread every Saturday' && it.contentType === 'Reel' && it.client.name === 'ZZC Bakery',
      'get returns sheet fields merged with workflow data', it);
    check(detail.data.history.some((h) => h.fieldName === 'created'), 'detail includes content history');
    const monthFilter = await call('GET', `/content?month=${iso(5).slice(0, 7)}&search=burst`, { token: A });
    check(monthFilter.data.items.length === 5, 'month + search filter', monthFilter.data.items.length);
    const dateRange = await call('GET', `/content?fromDate=${iso(5)}&toDate=${iso(6)}`, { token: A });
    check(dateRange.data.items.every((x) => x.contentDate >= iso(5) && x.contentDate <= iso(6)), 'inclusive date range filters use the Content Date field');
    check((await call('GET', `/content?fromDate=${iso(6)}&toDate=${iso(5)}`, { token: A })).status === 400, 'reversed date range is rejected');

    console.log('\n[10.5] Update');
    const u1 = await call('PUT', `/content/${ID(1)}`, { token: A, body: { caption: 'Fresh bread, now 20% off', platform: 'Facebook' } });
    check(u1.status === 200 && u1.data.item.caption === 'Fresh bread, now 20% off' && u1.data.item.platform === 'Facebook', 'update returns the new values');
    check(emu.sheet().rows[1][4] === 'ZZC Weekend offer' && emu.sheet().rows[1][3] === 'Facebook' && emu.sheet().rows[1].length === 5, 'only retained sheet fields are updated; the five-column width is preserved');
    const h1 = (await call('GET', `/content/${ID(1)}`, { token: A })).data.history.map((h) => h.fieldName);
    check(h1.includes('caption') && h1.includes('platform'), 'field changes recorded in history', h1);
    const idOnly = await call('PUT', `/content/${ID(1)}`, { token: A, body: { id: 99 } });
    check(idOnly.status === 400 && emu.sheet().rows[1][0] === ID(1), 'an update carrying only "id" is rejected and the ID is untouched');
    emu.call({ secret: SECRET, action: 'update', id: ID(1), record: { id: 77, notes: 'x' } });
    check(emu.sheet().rows[1][0] === ID(1), 'the script itself refuses to change the ID column');
    const formula = await call('PUT', `/content/${ID(2)}`, { token: A, body: { topic: '=IMPORTXML("http://evil")' } });
    check(String(emu.sheet().rows[2][4]).startsWith("'") && formula.data.item.topic === '=IMPORTXML("http://evil")', 'a formula-like topic is stored as text (no formula injection) and read back intact');

    const typedClient = await call('PUT', `/content/${ID(1)}`, { token: A, body: { clientName: 'ZZC Manually Typed Client', platform: 'WhatsApp' } });
    const typedMirror = await prisma.content.findUnique({ where: { sheetRowId: ID(1) } });
    const typedRefresh = await call('GET', '/content?refresh=true', { token: A });
    const typedReload = typedRefresh.data?.items?.find((item) => item.id === ID(1));
    check(typedClient.status === 200 && emu.sheet().rows[1][2] === 'ZZC Manually Typed Client' && emu.sheet().rows[1][3] === 'WhatsApp',
      'free-text client and platform values are written to the sheet', typedClient.body);
    check(typedMirror?.clientId === null && typedMirror?.clientName === 'ZZC Manually Typed Client' && typedClient.data.item.sheetRecord.client === 'ZZC Manually Typed Client',
      'an unmatched client name is mirrored without inventing a CRM client relation', typedMirror);
    check(typedReload?.sheetRecord?.client === 'ZZC Manually Typed Client' && typedReload.platform === 'WhatsApp',
      'free-text values persist after refresh and reload', typedReload);
    const restoreClient = await call('PUT', `/content/${ID(1)}`, { token: A, body: { clientId: client.id } });
    const restoredMirror = await prisma.content.findUnique({ where: { sheetRowId: ID(1) } });
    check(restoreClient.status === 200 && emu.sheet().rows[1][2] === 'ZZC Bakery' && restoredMirror?.clientId === client.id && restoredMirror?.clientName === 'ZZC Bakery',
      'test restores the original client value and mirror', restoreClient.body);

    // A teammate edits the topic directly in Google Sheets.
    emu.sheet().rows[1][4] = 'Edited in the sheet by hand';
    const synced = await call('GET', `/content/${ID(1)}`, { token: A });
    check(synced.data.item.topic === 'Edited in the sheet by hand', 'manual sheet edits are picked up on read');
    check(synced.data.history.some((h) => h.fieldName === 'topic' && /edited in Google Sheets/.test(h.newValue)), 'and recorded in history as a Google Sheets edit');

    // A row added directly in the sheet.
    const manual = emu.call({ secret: SECRET, action: 'create', record: { topic: 'ZZC Added in sheet', contentDate: iso(6), platform: 'LinkedIn' } });
    const afterManual = await call('GET', '/content', { token: A });
    const imported = afterManual.data.items.find((x) => x.id === manual.data.id);
    check(imported && imported.status === 'planning' && imported.client === null, 'a row added directly in the sheet appears (imported at Planning)', imported);

    console.log('\n[10.6] Delete');
    const del = await call('DELETE', `/content/${ID(4)}`, { token: A });
    check(del.status === 200 && !emu.sheet().rows.some((r) => r[0] === ID(4)), 'delete removes the sheet row');
    check((await prisma.content.findUnique({ where: { sheetRowId: ID(4) } })) === null, 'and the database mirror');
    check((await call('GET', `/content/${ID(4)}`, { token: A })).status === 404, 'deleted item -> 404');
    emu.call({ secret: SECRET, action: 'delete', id: 2 }); // someone deletes a row by hand
    const delGone = await call('DELETE', `/content/${ID(2)}`, { token: A });
    check(delGone.status === 200 && (await prisma.content.findUnique({ where: { sheetRowId: ID(2) } })) === null, 'deleting an item already removed from the sheet still cleans up the mirror');

    console.log('\n[10.7] Invalid ID');
    for (const bad of ['abc', '0', '-1', '1.5', '01', '99999999999']) {
      const r = await call('GET', `/content/${bad}`, { token: A });
      check(r.status === 400 || (bad === '99999999999' && r.status === 400), `GET /content/${bad} -> 400`, r.status);
    }
    check((await call('GET', '/content/99999', { token: A })).status === 404, 'GET unknown ID -> 404 (reported by the script)');
    check((await call('PUT', '/content/99999', { token: A, body: { notes: 'x' } })).status === 404, 'PUT unknown ID -> 404');
    check((await call('DELETE', '/content/99999', { token: A })).status === 404, 'DELETE unknown ID -> 404');
    check((await call('DELETE', '/content/abc', { token: A })).status === 400, 'DELETE malformed ID -> 400');
    check(emu.call({ secret: SECRET, action: 'get', id: 'abc' }).error.code === 'INVALID_ID', 'the script rejects a malformed ID on its own (INVALID_ID)');

    console.log('\n[10.8] Hidden ID and credentials');
    check(Object.keys(it).includes('id') && !Object.keys(it).some((k) => /sheetRowId|sheet_row_id/.test(k)), 'the API exposes the item id for internal use, and no internal key names');
    const allResponses = [empty, c1, listAll, detail, u1, del];
    check(allResponses.every((r) => !secretLeaks(r)), 'no response contains the script secret or URL');
    check(emu.call({ secret: 'wrong', action: 'list' }).error.code === 'UNAUTHORIZED' && emu.call({ action: 'list' }).error.code === 'UNAUTHORIZED', 'the script rejects a wrong or missing secret');
    const getReq = await fetch(scriptUrl);
    check(getReq.status === 404 || !(await getReq.text()).includes('items'), 'no data is served over GET');

    console.log('\n[10.9] Google Sheet failure');
    const mirrorsBefore = await prisma.content.count();
    const failures = [
      ['http500', 502, 'SHEET_HTTP_ERROR'],
      ['html', 502, 'SHEET_BAD_RESPONSE'],
      ['badjson', 502, 'SHEET_BAD_RESPONSE'],
      ['sheet', 502, 'SHEET_ERROR'],
      ['timeout', 504, 'SHEET_TIMEOUT'],
    ];
    for (const [mode, status, code] of failures) {
      emu.setMode(mode);
      const r = await call('GET', '/content', { token: A });
      const w = await call('POST', '/content', { token: A, body: base({ topic: `ZZC during ${mode}` }) });
      emu.setMode('normal');
      check(r.status === 200 && r.data?.syncStatus === 'stale' && /last successfully synchronized CRM records/.test(r.data.syncWarning) && !secretLeaks(r),
        `${mode}: list falls back to saved CRM mirrors with a warning`, r.body);
      check(w.status >= 500 && !secretLeaks(w), `${mode}: create fails cleanly`, w.body);
    }
    // The lock guards writes only; reads keep working while another write holds it.
    emu.setMode('busy');
    const busyRead = await call('GET', '/content', { token: A });
    const busyWrite = await call('POST', '/content', { token: A, body: base({ topic: 'ZZC during busy' }) });
    emu.setMode('normal');
    check(busyRead.status === 200, 'busy (lock held): reads still succeed');
    check(busyWrite.status === 503 && busyWrite.body?.code === 'SHEET_BUSY' && /retry/i.test(busyWrite.body.message), 'busy: create -> 503 SHEET_BUSY surfaces the Apps Script retry message', busyWrite.body);
    check((await prisma.content.count()) === mirrorsBefore, 'no database rows were created by any failed create');
    check((await call('GET', '/content', { token: A })).status === 200, 'service recovers as soon as the sheet is back');

    emu.setProperty('SHARED_SECRET', 'rotated-on-google-side');
    const misconfigured = await call('GET', '/content', { token: A });
    emu.setProperty('SHARED_SECRET', SECRET);
    check(misconfigured.status === 200 && misconfigured.data?.syncStatus === 'stale' && /synchronization failed/.test(misconfigured.data.syncWarning) && !secretLeaks(misconfigured),
      'secret mismatch keeps saved CRM mirrors available without revealing credentials', misconfigured.body);

    const notConfigured = await call('GET', '/content', { token: await login(process.env.SEED_ADMIN_USERNAME || 'admin', process.env.SEED_ADMIN_PASSWORD), base: unconfigured.base });
    check(notConfigured.status === 503 && notConfigured.body.code === 'CONTENT_CALENDAR_NOT_CONFIGURED', 'backend without Apps Script configured -> 503', notConfigured.body);

    // =======================================================================
    console.log('\n=== PHASE 11 — SMM WORKFLOW ===');
    // =======================================================================

    const act = (token, action, body = {}, id = W) => call('POST', `/content/${id}/actions/${action}`, { token, body });
    const detailOf = async (token = S, id = W) => (await call('GET', `/content/${id}`, { token })).data;

    console.log('\n[11.1] Permissions to manage');
    check((await call('POST', '/content', { token: O, body: base() })).status === 403, 'a non-SMM employee cannot create content (403)');
    check((await call('POST', '/content', { token: E, body: base() })).status === 403, 'an SMM employee cannot create content (Admin only)');
    const FINAL = plainFinalOffset(10);
    const created = await call('POST', '/content', { token: S, body: base({ topic: 'ZZC Diwali campaign', caption: 'Light up your Diwali', contentType: 'Carousel', finalDeadline: iso(FINAL) }) });
    check(created.status === 201, 'an Admin assigned to SMM can create content');
    const W = created.data.item.id;
    check(created.data.item.smmOwner?.id === contentAdmin.id, 'the Admin creator becomes the SMM owner by default');
    const opts = await call('GET', '/content/options', { token: S });
    check(opts.status === 200 && opts.data.clients.some((c) => c.id === client.id) && opts.data.people.some((p) => p.id === designerUser.id),
      'Admin gets every client and active employee for the forms');
    const employeeList = await call('GET', '/content', { token: E });
    check(employeeList.status === 200 && employeeList.data.canManage === false && employeeList.data.items.some((x) => x.id === W),
      'SMM employee can view authorized department records without management permission');
    check((await call('GET', '/content/options', { token: E })).status === 403, 'SMM employees cannot access management options');
    check((await call('PUT', `/content/${W}`, { token: E, body: { topic: 'Unauthorized edit' } })).status === 403, 'SMM employees cannot edit through the API');
    check((await call('DELETE', `/content/${W}`, { token: E })).status === 403, 'SMM employees cannot delete through the API');
    check((await act(E, 'submit_plan')).status === 403, 'SMM employees cannot call content workflow write APIs');
    check((await call('GET', '/content/options', { token: O })).status === 403, 'form options are refused to non-managers (403)');
    check(!(await call('GET', '/content', { token: O })).data.items.some((x) => x.id === W), 'a non-SMM employee does not see it in the calendar');
    check((await call('GET', `/content/${W}`, { token: O })).status === 404, '...and gets 404 opening it');

    let dd = await detailOf();
    check(JSON.stringify(dd.permissions.actions) === JSON.stringify(['submit_plan', 'cancel']), 'at Planning the next steps are submit_plan / cancel', dd.permissions.actions);
    check((await act(S, 'publish')).body.code === 'INVALID_TRANSITION', 'publishing straight from Planning is refused (409 INVALID_TRANSITION)');
    check((await act(S, 'fly_to_moon')).status === 404, 'unknown action -> 404');

    console.log('\n[11.2] Content Planning -> Client Review');
    let r = await act(S, 'submit_plan', { note: 'Sent on WhatsApp' });
    check(r.data?.item?.status === 'plan_review' && r.data.item.approvalStatus === 'pending', 'submit_plan -> Client Review (Plan), awaiting client');
    check(emu.sheet().rows.find((x) => x[0] === W).length === 5, 'workflow state stays in the CRM mirror without adding a sheet column');

    console.log('\n[11.3] Client Feedback -> Changes Requested');
    check((await act(S, 'record_plan_feedback', { decision: 'changes_requested' })).body.code === 'FEEDBACK_REQUIRED', 'changes requested without feedback -> 400');
    check((await act(S, 'record_plan_feedback', { decision: 'maybe' })).status === 400, 'invalid decision -> 400');
    r = await act(S, 'record_plan_feedback', { decision: 'changes_requested', feedback: 'Use festive gold colours and add the store address' });
    check(r.data.item.status === 'plan_changes_requested' && r.data.item.approvalStatus === 'changes_requested', 'client feedback recorded -> Changes Requested');
    check(r.data.item.clientFeedback === 'Use festive gold colours and add the store address' && r.data.item.revisionCount === 1, 'feedback stored, revision count 1');
    check(r.data.revisions.length === 1 && r.data.revisions[0].kind === 'plan' && r.data.revisions[0].status === 'open' && r.data.revisions[0].submittedBy.id === contentAdmin.id,
      'revision #1 (plan) opened, recorded by Admin', r.data.revisions);

    await call('PUT', `/content/${W}`, { token: S, body: { caption: 'Light up your Diwali — visit us at MG Road' } });
    r = await act(S, 'submit_plan');
    check(r.data.item.status === 'plan_review' && r.data.revisions[0].status === 'completed', 're-submitted plan; revision #1 marked completed');

    console.log('\n[11.4] Approved -> Production assignment');
    r = await act(S, 'record_plan_feedback', { decision: 'approved', feedback: 'Looks great' });
    check(r.data.item.status === 'plan_approved' && r.data.item.approvalStatus === 'approved', 'plan approved');
    check((await act(D, 'submit_production')).status === 403, 'the designer cannot call content write APIs before assignment');
    const inactive = await user('gone', 'Graphic Design');
    await prisma.user.update({ where: { id: inactive.id }, data: { status: 'inactive' } });
    check((await act(S, 'assign_production', { designerId: inactive.id })).body.code === 'INACTIVE_DESIGNER', 'cannot assign production to an inactive employee');
    r = await act(S, 'assign_production', { designerId: designerUser.id });
    check(r.data.item.status === 'in_production' && r.data.item.designer.id === designerUser.id, 'production assigned -> In Production');
    check(r.data.item.designDeadline === iso(FINAL - 2), 'production deadline = final deadline − 2 days', r.data.item.designDeadline);
    const task = await prisma.task.findFirst({ where: { contentId: (await prisma.content.findUnique({ where: { sheetRowId: W } })).id, parentTaskId: { not: null } } });
    check(task && task.assigneeId === designerUser.id && task.status === 'to_do' && task.dueDate.toISOString().startsWith(iso(FINAL - 2)) && task.clientId === client.id,
      'a production task was created for the designer, due on the design deadline', task);
    check(emu.sheet().rows.find((x) => x[0] === W).length === 5, 'production assignments stay in the CRM mirror without adding a sheet column');

    const designerView = await call('GET', `/content/${W}`, { token: D });
    check(designerView.status === 200 && JSON.stringify(designerView.data.permissions.actions) === JSON.stringify(['submit_production']) && !designerView.data.permissions.canEdit,
      'the assigned designer can submit production progress but cannot edit planning fields', designerView.data?.permissions);
    const myTasks = await call('GET', '/tasks?mine=true', { token: D });
    check(myTasks.data.tasks.some((t) => t.id === task.id), 'the production task is on the designer’s task list');

    console.log('\n[11.5] Production -> SMM Review (with internal rework)');
    check((await act(D, 'smm_review', { decision: 'approved' })).status === 403, 'the designer cannot approve their own work (403)');
    r = await act(D, 'submit_production', { note: 'v1 uploaded to Drive' });
    check(r.data.item.status === 'smm_review', 'assigned designer submits production progress -> SMM Review');
    check((await prisma.task.findUnique({ where: { id: task.id } })).status === 'pending_approval', 'production task -> Pending Approval');
    r = await act(S, 'smm_review', { decision: 'changes_requested', feedback: 'Logo is too small' });
    check(r.data.item.status === 'in_production' && r.data.item.revisionCount === 1, 'SMM sends it back -> In Production; internal rework is not a client revision');
    check((await prisma.task.findUnique({ where: { id: task.id } })).status === 'in_progress', 'production task -> In Progress');
    await act(S, 'submit_production', { note: 'v2 with larger logo' });
    r = await act(S, 'smm_review', { decision: 'approved' });
    check(r.data.item.status === 'final_review' && r.data.item.approvalStatus === 'pending', 'SMM approves -> Client Review (Final), awaiting client');

    console.log('\n[11.6] Client Review -> Revision');
    r = await act(S, 'record_final_feedback', { decision: 'changes_requested', feedback: 'Change the CTA to "Order now"' });
    check(r.data.item.status === 'revision_requested' && r.data.item.revisionCount === 2, 'client asks for a revision -> Revision Requested, count 2');
    const rev2 = r.data.revisions.find((x) => x.revisionNumber === 2);
    check(rev2?.kind === 'final' && rev2.assignedTo.id === designerUser.id && rev2.status === 'open', 'revision #2 (final) assigned to the designer', rev2);
    check((await prisma.task.findUnique({ where: { id: task.id } })).status === 'revision_required', 'production task -> Revision Required');
    check(JSON.stringify((await detailOf(D)).permissions.actions) === JSON.stringify([]), 'the designer cannot resubmit');
    r = await act(S, 'submit_production', { note: 'CTA changed' });
    check(r.data.item.status === 'smm_review' && r.data.revisions.find((x) => x.revisionNumber === 2).status === 'completed', 'resubmitted; revision #2 completed');
    await act(S, 'smm_review', { decision: 'approved' });

    console.log('\n[11.7] Approved -> Published');
    r = await act(S, 'record_final_feedback', { decision: 'approved', feedback: 'Perfect, go ahead' });
    check(r.data.item.status === 'approved' && r.data.item.approvalStatus === 'approved', 'client approves the final -> Approved');
    const doneTask = await prisma.task.findUnique({ where: { id: task.id } });
    check(doneTask.status === 'completed' && doneTask.completedAt, 'production task completed');
    check((await act(S, 'publish', { postLink: 'not a url' })).status === 400, 'invalid post link -> 400');
    r = await act(S, 'publish', { postLink: 'https://instagram.com/p/zzc123' });
    check(r.data.item.status === 'published' && r.data.item.postLink === 'https://instagram.com/p/zzc123' && r.data.item.publishedDate, 'published with link and date');
    const pubRow = emu.sheet().rows.find((x) => x[0] === W);
    check(pubRow.length === 5 && r.data.item.postLink === 'https://instagram.com/p/zzc123' && r.data.item.revisionCount === 2, 'published link and revision workflow data remain in the CRM mirror');
    check(r.data.permissions.actions.length === 0 && r.data.permissions.canEdit === false && r.data.permissions.canDelete === false, 'no further actions, edits or delete once published');
    check((await call('PUT', `/content/${W}`, { token: S, body: { caption: 'x' } })).body.code === 'CONTENT_LOCKED', 'editing published content -> 409');
    check((await call('DELETE', `/content/${W}`, { token: A })).body.code === 'CONTENT_PUBLISHED', 'deleting published content -> 409');

    console.log('\n[11.8] Revision history and content history');
    const final = await detailOf(A);
    check(final.revisions.length === 2 && final.revisions.every((x) => x.status === 'completed'), 'revision history: 2 revisions, both completed');
    const stages = final.history.filter((h) => h.fieldName === 'status').map((h) => h.newValue).reverse();
    const expected = ['Client Review (Plan)', 'Changes Requested (Plan)', 'Client Review (Plan)', 'Plan Approved', 'In Production', 'SMM Review', 'In Production', 'SMM Review', 'Client Review (Final)', 'Revision Requested', 'SMM Review', 'Client Review (Final)', 'Approved', 'Published'];
    check(JSON.stringify(stages) === JSON.stringify(expected), 'content history records every stage in order', stages);
    const feedbacks = final.history.filter((h) => h.fieldName === 'client_feedback').map((h) => h.newValue);
    check(feedbacks.length === 4, 'all 4 client feedback entries are in history', feedbacks);
    check(final.history.every((h) => h.changedBy === null || h.changedBy.id), 'each history entry records who made the change');
    const taskHistory = await prisma.taskHistory.findMany({ where: { taskId: task.id }, orderBy: { id: 'asc' } });
    check(taskHistory.map((h) => h.newValue).join('>') === [taskHistory[0].newValue, 'pending_approval', 'in_progress', 'pending_approval', 'revision_required', 'pending_approval', 'completed'].join('>'),
      'production task history mirrors the workflow', taskHistory.map((h) => h.newValue));
    check((await prisma.activityLog.count({ where: { entityType: 'content', action: { startsWith: 'CONTENT_' } } })) >= 14, 'every workflow step is in the activity log');

    console.log('\n[11.9] Cancel and delete in the middle of production');
    const second = (await call('POST', '/content', { token: S, body: base({ topic: 'ZZC Cancelled post', finalDeadline: iso(9) }) })).data.item.id;
    await act(S, 'submit_plan', {}, second);
    await act(S, 'record_plan_feedback', { decision: 'approved' }, second);
    await act(S, 'assign_production', { designerId: designerUser.id }, second);
    r = await act(S, 'cancel', { reason: 'Client paused campaign' }, second);
    const secondMirror = await prisma.content.findUnique({ where: { sheetRowId: second } });
    const secondTasks = await prisma.task.findMany({ where: { contentId: secondMirror.id } });
    check(r.data.item.status === 'cancelled' && secondTasks.length === 2 && secondTasks.every((t) => t.status === 'cancelled'),
      'cancel -> Cancelled; parent and production tasks both cancelled', secondTasks.map((t) => t.status));
    check(r.data.permissions.actions.length === 0, 'no actions after cancel');

    const third = (await call('POST', '/content', { token: S, body: base({ topic: 'ZZC Deleted mid-production', finalDeadline: iso(9) }) })).data.item.id;
    await act(S, 'submit_plan', {}, third);
    await act(S, 'record_plan_feedback', { decision: 'approved' }, third);
    await act(S, 'assign_production', { designerId: designerUser.id }, third);
    const thirdMirror = await prisma.content.findUnique({ where: { sheetRowId: third } });
    const thirdTaskId = (await prisma.task.findFirst({ where: { contentId: thirdMirror.id, parentTaskId: { not: null } } })).id;
    check((await call('DELETE', `/content/${third}`, { token: S })).status === 200, 'deleting content in production is allowed');
    const orphanTask = await prisma.task.findUnique({ where: { id: thirdTaskId } });
    check(orphanTask.status === 'cancelled' && orphanTask.contentId === null, 'its production task is cancelled and unlinked, not left open');

    console.log('\n[11.10] Sheet failure mid-workflow changes nothing');
    const fourth = (await call('POST', '/content', { token: S, body: base({ topic: 'ZZC Failure check' }) })).data.item.id;
    emu.setMode('http500');
    const failedStep = await act(S, 'submit_plan', {}, fourth);
    emu.setMode('normal');
    const fourthAfter = await detailOf(S, fourth);
    check(failedStep.status === 502 && fourthAfter.item.status === 'planning' && !fourthAfter.history.some((h) => h.fieldName === 'status'),
      'a workflow step during a sheet outage fails and leaves stage + history untouched');

    console.log('\n[11.11] Department assignment and filters');
    const designing = await call('POST', '/content', { token: A, body: base({ department: 'Designing', topic: 'ZZC Designing department sample' }) });
    const cinematographer = await call('POST', '/content', { token: A, body: base({ department: 'Cinematographer', topic: 'ZZC Cinematographer department sample' }) });
    const deniedSeo = await call('POST', '/content', { token: A, body: base({ department: 'SEO', topic: 'ZZC SEO department sample' }) });
    const deniedWeb = await call('POST', '/content', { token: A, body: base({ department: 'Web Development', topic: 'ZZC Web department sample' }) });
    const unassignedDraft = await call('POST', '/content', { token: S, body: base({ department: 'SMM', topic: 'ZZC editable unassigned sample' }) });
    const unassignedUpdate = await call('PUT', `/content/${unassignedDraft.data.item.id}`, { token: S, body: { department: null } });
    check(designing.data.item.department === 'Designing' && cinematographer.data.item.department === 'Cinematographer', 'eligible departments are stored in the CRM mirror');
    check(emu.sheet().rows.find((row) => row[0] === designing.data.item.id).length === 5, 'department association does not add a Sheet column');
    check(deniedSeo.status === 400 && deniedWeb.status === 400, 'SEO and Web Development cannot be assigned calendar records');
    check((await call('GET', '/content?department=Designing', { token: S })).data.items.every((x) => x.department === 'Designing'), 'Designing filter returns only Designing records');
    check((await call('GET', '/content?department=Cinematographer', { token: S })).data.items.every((x) => x.department === 'Cinematographer'), 'Cinematographer filter returns only Cinematographer records');
    check((await call('GET', '/content?department=SMM', { token: S })).data.items.every((x) => x.department === 'SMM'), 'SMM filter returns only SMM records');
    const unassigned = emu.call({ secret: SECRET, action: 'create', record: { contentDate: iso(5), client: client.name, platform: 'Website', topic: 'ZZC legacy unassigned department', department: null } });
    const unassignedItems = (await call('GET', '/content?department=Unassigned', { token: S })).data.items;
    check(unassignedItems.some((x) => x.id === unassigned.data.id && x.department === null) && unassignedItems.some((x) => x.id === unassignedDraft.data.item.id && x.department === null && unassignedUpdate.data.item.department === null), 'legacy rows and edited content without a department remain visible under Unassigned');
    check((await call('GET', '/content?department=Other', { token: S })).status === 400, 'unsupported department filter values are rejected');
  } catch (e) {
    failed++;
    console.error('UNEXPECTED:', e);
  } finally {
    await cleanup().catch((e) => console.error('cleanup failed', e));
    await backend.stop();
    await unconfigured.stop();
    await emu.stop();
    await prisma.$disconnect();
  }

  console.log(`\n================  ${passed} passed, ${failed} failed  ================\n`);
  if (failed) process.exitCode = 1;
})();
