/**
 * Exercises the real idempotent demo seeder against Apps Script emulator and
 * an in-memory Prisma-shaped stub. No live Sheet or database is modified.
 */
const crypto = require('crypto');
const { createEmulator } = require('./support/appsScriptEmulator');

const secret = crypto.randomBytes(32).toString('hex');
process.env.GOOGLE_APPS_SCRIPT_SECRET = secret;
process.env.GOOGLE_APPS_SCRIPT_TIMEOUT_MS = '5000';
process.env.CONTENT_SHEET_CACHE_MS = '0';

const headers = [
  'ID', 'Content Date', 'Client', 'Platform', 'Topic',
];

function fakeDatabase() {
  const departments = new Map();
  const clients = new Map();
  const content = new Map();
  let clientId = 1;
  let contentId = 1;
  return {
    departments,
    clients,
    contentRows: content,
    department: {
      upsert: async ({ where, create }) => {
        const row = departments.get(where.name) || { id: departments.size + 1, ...create };
        departments.set(where.name, row);
        return row;
      },
    },
    client: {
      findFirst: async ({ where }) => [...clients.values()].find((row) => row.name === where.name) || null,
      create: async ({ data }) => {
        const row = { id: clientId++, ...data };
        clients.set(row.id, row);
        return row;
      },
    },
    content: {
      findUnique: async ({ where }) => content.get(where.sheetRowId) || null,
      create: async ({ data }) => {
        if (content.has(data.sheetRowId)) throw Object.assign(new Error('duplicate'), { code: 'P2002' });
        const row = { id: contentId++, ...data };
        content.set(row.sheetRowId, row);
        return row;
      },
    },
  };
}

(async () => {
  const emulator = createEmulator({ secret });
  emulator.addRawSheet('Content Calendar', [headers]);
  const url = await emulator.start();
  process.env.GOOGLE_APPS_SCRIPT_URL = url;

  try {
    const sheet = require('../src/integrations/googleSheets/contentSheetClient');
    const { seedDepartmentDemo, records, DEMO_PREFIX } = require('../scripts/seed-content-department-demo');
    const env = require('../src/config/env');
    const originalUrl = env.googleAppsScriptUrl;
    const db = fakeDatabase();
    const first = await seedDepartmentDemo({ sheetClient: sheet, db, log: () => {} });
    const firstRows = await sheet.list({ fresh: true });
    const second = await seedDepartmentDemo({ sheetClient: sheet, db, log: () => {} });
    const secondRows = await sheet.list({ fresh: true });

    const counts = Object.fromEntries(['Designing', 'SMM', 'Cinematographer'].map((department) => [
      department,
      secondRows.filter((row) => db.contentRows.get(row.id)?.department === department).length,
    ]));
    const markers = secondRows.filter((row) => String(db.contentRows.get(row.id)?.notes || '').includes(DEMO_PREFIX));
    const checks = [
      ['first run creates all twelve demo rows', first.created === 12 && first.demoRows === 12],
      ['demo rows are evenly assigned across departments', Object.values(counts).every((count) => count === 4)],
      ['rows use planning, not-sent, and the requested demo marker in the CRM mirror', markers.length === 12 && markers.every((row) => db.contentRows.get(row.id)?.status === 'planning' && db.contentRows.get(row.id)?.approvalStatus === 'not_sent')],
      ['demo owners remain unassigned in the CRM mirror', markers.every((row) => db.contentRows.get(row.id)?.assignedToId == null && db.contentRows.get(row.id)?.designerId == null)],
      ['second run creates no duplicate Sheet or Prisma records', second.created === 0 && second.alreadyPresent === 12 && firstRows.length === 12 && secondRows.length === 12 && db.contentRows.size === 12],
      ['Sage GFX client is created once and the three department rows are idempotent', db.clients.size === 1 && db.departments.size === 3],
      ['seed definition contains the requested twelve examples', records.length === 12],
    ];
    let failures = 0;
    for (const [label, pass] of checks) {
      console.log(`${pass ? 'PASS' : 'FAIL'} - ${label}`);
      if (!pass) failures += 1;
    }

    const oldSchemaEmulator = createEmulator({ secret });
    oldSchemaEmulator.addRawSheet('Content Calendar', [headers.slice(0, -1)]);
    const oldSchemaUrl = await oldSchemaEmulator.start();
    env.googleAppsScriptUrl = oldSchemaUrl;
    let refused = false;
    const untouchedDb = fakeDatabase();
    try {
      await seedDepartmentDemo({ sheetClient: sheet, db: untouchedDb, log: () => {} });
    } catch {
      refused = true;
    } finally {
      env.googleAppsScriptUrl = originalUrl;
      await oldSchemaEmulator.stop();
    }
    const safeRefusal = refused && untouchedDb.departments.size === 0 && untouchedDb.clients.size === 0 && untouchedDb.contentRows.size === 0;
    console.log(`${safeRefusal ? 'PASS' : 'FAIL'} - old Sheet schema is refused before any seed writes`);
    if (!safeRefusal) failures += 1;
    process.exitCode = failures ? 1 : 0;
  } catch (error) {
    console.error('FAIL - demo seed integration:', error.code || error.message);
    process.exitCode = 1;
  } finally {
    await emulator.stop();
  }
})();
