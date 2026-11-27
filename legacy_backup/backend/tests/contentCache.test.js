/**
 * Content sheet cache (contentSheetClient.js): fewer, faster calls to Google
 * without ever showing data that a CRM write has replaced.
 *
 *   npm run test:content-cache
 *
 * Runs the real client against the Apps Script emulator (no database). Every
 * request that reaches the "script" is counted, so the test proves when the
 * cache answered and when Google was really asked.
 */
const crypto = require('crypto');

const SECRET = crypto.randomBytes(32).toString('hex');
process.env.CONTENT_SHEET_CACHE_MS = '300';
process.env.CONTENT_SHEET_MAX_STALE_MS = '2000';
process.env.CONTENT_SHEET_REFRESH_MS = '0';

const { createEmulator } = require('./support/appsScriptEmulator');

let passed = 0;
let failed = 0;
const check = (cond, m, extra) => {
  if (cond) { passed++; console.log('  PASS -', m); }
  else { failed++; console.log('  FAIL -', m, extra !== undefined ? ':: ' + JSON.stringify(extra).slice(0, 300) : ''); }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const emu = createEmulator({ secret: SECRET });
  const url = await emu.start();
  emu.addRawSheet('Content Calendar', [[
    'ID', 'Content Date', 'Client', 'Platform', 'Topic',
  ]]);
  process.env.GOOGLE_APPS_SCRIPT_URL = url;
  process.env.GOOGLE_APPS_SCRIPT_SECRET = SECRET;

  // Count the calls that reach the script, and optionally slow "list" down.
  const calls = [];
  let listDelayMs = 0;
  const realFetch = global.fetch;
  global.fetch = async (u, opts) => {
    if (String(u) === url) {
      const action = JSON.parse(opts.body).action;
      calls.push(action);
      if (action === 'list' && listDelayMs) await sleep(listDelayMs);
    }
    return realFetch(u, opts);
  };
  const count = (action) => calls.filter((a) => a === action).length;

  const env = require('../src/config/env');
  const sheet = require('../src/integrations/googleSheets/contentSheetClient');

  try {
    const record = (topic) => ({ topic, platform: 'Instagram', contentDate: '2026-09-20' });
    const topicOf = (items, id) => items.find((r) => Number(r.id) === Number(id))?.topic;

    console.log('\n[cache] first read and fresh reads');
    const first = await sheet.list();
    check(Array.isArray(first) && count('list') === 1, 'the first read goes to the sheet');
    const t0 = Date.now();
    await sheet.list();
    await sheet.list();
    check(count('list') === 1 && Date.now() - t0 < 50, 'reads within the cache window are answered from memory (no call to Google)');

    console.log('\n[cache] CRM writes update the cache immediately');
    const a = await sheet.create(record('Created in CRM'));
    let items = await sheet.list();
    check(count('list') === 1 && topicOf(items, a.id) === 'Created in CRM', 'a created row is listed at once, without re-reading the sheet');
    await sheet.update(a.id, { topic: 'Updated in CRM' });
    items = await sheet.list();
    check(count('list') === 1 && topicOf(items, a.id) === 'Updated in CRM', 'an updated row shows its new values at once');
    const b = await sheet.create(record('To be deleted'));
    await sheet.remove(b.id);
    items = await sheet.list();
    check(count('list') === 1 && !items.some((r) => Number(r.id) === Number(b.id)), 'a deleted row disappears at once');
    const cachedGet = await sheet.get(a.id, { allowCached: true });
    check(cachedGet.topic === 'Updated in CRM' && count('get') === 0, 'viewing one item can use the cached row');
    await sheet.get(a.id);
    check(count('get') === 1, 'reads before an update always go to the sheet');

    console.log('\n[cache] edits typed directly into the sheet');
    const row = emu.sheet().rows.find((r) => Number(r[0]) === Number(a.id));
    row[4] = 'Edited in Google Sheets';
    items = await sheet.list();
    check(topicOf(items, a.id) === 'Updated in CRM', 'within the cache window a direct sheet edit is not re-read yet');
    items = await sheet.list({ fresh: true });
    check(count('list') === 2 && topicOf(items, a.id) === 'Edited in Google Sheets', 'the Refresh button (fresh read) shows the sheet edit immediately');

    console.log('\n[cache] stale data is served instantly and refreshed behind the scenes');
    row[4] = 'Second sheet edit';
    await sleep(400); // past CONTENT_SHEET_CACHE_MS, within MAX_STALE
    const t1 = Date.now();
    items = await sheet.list();
    check(Date.now() - t1 < 50 && topicOf(items, a.id) === 'Edited in Google Sheets', 'a stale cache is still answered instantly');
    await sleep(300);
    check(count('list') === 3, 'and a background refresh was started');
    items = await sheet.list();
    check(topicOf(items, a.id) === 'Second sheet edit', 'the next read shows the refreshed data');

    console.log('\n[cache] a slow read never overwrites a newer CRM write');
    await sleep(400);
    listDelayMs = 700;
    const slowRead = sheet.list({ fresh: true }); // starts before the write
    await sleep(100);
    await sheet.update(a.id, { topic: 'Written while a read was in flight' });
    const readResult = await slowRead;
    listDelayMs = 0;
    items = await sheet.list();
    check(Array.isArray(readResult) && topicOf(items, a.id) === 'Written while a read was in flight', 'the cache keeps the write, not the older read that finished later');

    console.log('\n[cache] very old data is not served');
    await sleep(2100); // past CONTENT_SHEET_MAX_STALE_MS
    row[4] = 'After a long idle';
    const before = count('list');
    items = await sheet.list();
    check(count('list') === before + 1 && topicOf(items, a.id) === 'After a long idle', 'after the maximum staleness the request waits for a fresh read');

    console.log('\n[cache] concurrent reads share one call');
    const c0 = count('list');
    listDelayMs = 300;
    await Promise.all([sheet.list({ fresh: true }), sheet.list({ fresh: true }), sheet.list({ fresh: true })]);
    listDelayMs = 0;
    check(count('list') === c0 + 1, 'three simultaneous refreshes make a single call to Google');

    console.log('\n[cache] errors and switching the cache off');
    await sleep(2100);
    emu.setMode('html');
    let err = null;
    try { await sheet.list(); } catch (e) { err = e; }
    check(err && err.status === 502, 'when the cache is too old and Google fails, the error is reported (no silent old data)');
    emu.setMode('normal');
    env.contentSheetCacheMs = 0;
    const c1 = count('list');
    await sheet.list();
    await sheet.list();
    check(count('list') === c1 + 2, 'CONTENT_SHEET_CACHE_MS=0 sends every read to the sheet');
  } catch (e) {
    failed++;
    console.error('  ERROR -', e);
  } finally {
    global.fetch = realFetch;
    await emu.stop();
    console.log(`\n================  ${passed} passed, ${failed} failed  ================`);
    process.exit(failed ? 1 : 0);
  }
})();
