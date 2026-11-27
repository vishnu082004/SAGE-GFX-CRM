const assert = require('node:assert/strict');
const Module = require('node:module');

const servicePath = require.resolve('../src/services/content.service');
const headers = ['ID', 'Content Date', 'Client', 'Platform', 'Topic'];
const rows = [
  { id: 1, contentDate: '2026-11-25', client: 'Test Client', platform: 'Instagram', topic: 'Sample Content Test' },
  { id: 2, contentDate: '2026-11-28', client: 'testuh', platform: 'Facebook', topic: 'sample' },
  { id: 3, contentDate: '2026-11-30', client: null, platform: 'Instagram', topic: 'third post' },
  { id: 4, contentDate: '26.11.26', client: 'surya', platform: 'WhatsApp', topic: 'fourth post' },
];

const records = new Map();
let nextRecordId = 1;
let sheetRows = rows.map((row) => ({ ...row }));
let sheetError = null;
let databaseError = null;

const mirrorCopy = (record) => ({
  ...record,
  client: null,
  assignedTo: null,
  designer: null,
  tasks: [],
});
const findRows = (where) => {
  const values = [...records.values()];
  return where?.sheetRowId?.in ? values.filter((record) => where.sheetRowId.in.includes(record.sheetRowId)) : values;
};
const makeTx = () => ({
  content: {
    findMany: async ({ where }) => findRows(where).map(mirrorCopy),
    create: async ({ data }) => {
      if (records.has(data.sheetRowId)) {
        const error = new Error('Unique sheet ID');
        error.code = 'P2002';
        throw error;
      }
      const record = { id: nextRecordId++, ...data, status: 'planning', approvalStatus: 'not_sent', revisionCount: 0 };
      records.set(record.sheetRowId, record);
      return mirrorCopy(record);
    },
    update: async ({ where, data }) => {
      const record = [...records.values()].find((item) => item.id === where.id);
      Object.assign(record, data);
      return mirrorCopy(record);
    },
    findUnique: async ({ where }) => mirrorCopy(records.get(where.sheetRowId)),
  },
  client: { findFirst: async () => null },
  task: { updateMany: async () => ({ count: 0 }) },
});

const prisma = {
  $transaction: async (work) => {
    if (databaseError) throw databaseError;
    return work(makeTx());
  },
  content: {
    findMany: async ({ where } = {}) => {
      if (databaseError) throw databaseError;
      return findRows(where).map(mirrorCopy);
    },
    create: async (args) => makeTx().content.create(args),
    update: async (args) => makeTx().content.update(args),
    findUnique: async (args) => makeTx().content.findUnique(args),
  },
  client: { findFirst: async () => null },
  task: { updateMany: async () => ({ count: 0 }) },
};
const sheet = {
  list: async () => {
    if (sheetError) throw sheetError;
    return sheetRows.map((row) => ({ ...row }));
  },
  ping: async () => ({ sheet: 'Content Calendar', headers }),
};

const originalLoad = Module._load;
Module._load = function loadWithCalendarMocks(request, parent, isMain) {
  if (parent?.filename === servicePath) {
    if (request === '../config/database') return { prisma };
    if (request === '../integrations/googleSheets/contentSheetClient') return sheet;
    if (request === './activity.service') return { log: async () => {} };
    if (request === './production.service' || request === './notification.service') return {};
    if (request === './attendance.service') return { businessDateKey: () => '2026-11-25' };
    if (request === '../utils/access') return { isAdmin: (actor) => actor.role?.name === 'admin' };
  }
  return originalLoad.call(this, request, parent, isMain);
};

const service = require(servicePath);
Module._load = originalLoad;
const actor = { id: 1, role: { name: 'admin' } };
const ids = (result) => result.items.map((item) => item.id).sort((a, b) => a - b);

(async () => {
  const initial = await service.list({ refresh: true }, actor);
  assert.deepEqual(ids(initial), [1, 2, 3, 4]);
  assert.equal(initial.syncStatus, 'success');
  assert.equal(initial.items.find((item) => item.id === 4).contentDate, '2026-11-26');

  const countBeforeRefresh = records.size;
  const repeats = await Promise.all([1, 2, 3].map(() => service.list({ refresh: true }, actor)));
  assert.ok(repeats.every((result) => result.syncStatus === 'success'));
  assert.equal(records.size, countBeforeRefresh, 'repeated refresh does not create duplicate mirrors');

  sheetError = new Error('temporary Apps Script outage');
  const outage = await service.list({ refresh: true }, actor);
  assert.equal(outage.syncStatus, 'stale');
  assert.match(outage.syncWarning, /last successfully synchronized CRM records/);
  assert.deepEqual(ids(outage), [1, 2, 3, 4]);
  sheetError = null;

  const beforeCorruptInput = [...records.values()].map((record) => ({ ...record }));
  sheetRows[1].id = 1;
  const duplicate = await service.list({ refresh: true }, actor);
  assert.equal(duplicate.syncStatus, 'stale');
  assert.deepEqual(ids(duplicate), [1, 2, 3, 4]);
  sheetRows[1].id = 2;

  for (const [rowIndex, field, badValue] of [
    [0, 'id', '1'],
    [1, 'platform', null],
    [2, 'client', 123],
    [3, 'topic', null],
  ]) {
    const originalValue = sheetRows[rowIndex][field];
    sheetRows[rowIndex][field] = badValue;
    const invalidRow = await service.list({ refresh: true }, actor);
    sheetRows[rowIndex][field] = originalValue;
    assert.equal(invalidRow.syncStatus, 'stale');
    assert.deepEqual(ids(invalidRow), [1, 2, 3, 4]);
  }

  sheetRows[3].contentDate = '31.02.26';
  const invalidDate = await service.list({ refresh: true }, actor);
  assert.equal(invalidDate.syncStatus, 'stale');
  assert.deepEqual(ids(invalidDate), [1, 2, 3, 4]);
  sheetRows[3].contentDate = '26.11.26';
  assert.deepEqual([...records.values()].map((record) => record.contentDate?.toISOString().slice(0, 10)),
    beforeCorruptInput.map((record) => record.contentDate?.toISOString().slice(0, 10)), 'invalid sheet data does not overwrite mirrors');

  databaseError = Object.assign(new Error('missing schema column'), { code: 'P2022', meta: { column: 'sage_crm.content.client_name' } });
  await assert.rejects(service.list({ refresh: true }, actor), (error) => error.code === 'CONTENT_SCHEMA_OUT_OF_SYNC' && error.status === 503);
  databaseError = null;

  console.log('[Content reliability] repeated refresh, duplicate IDs, invalid dates, and database fallback verified');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
