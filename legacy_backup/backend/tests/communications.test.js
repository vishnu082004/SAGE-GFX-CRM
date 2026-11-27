/**
 * Phase 14 — communication history: CRUD, links, search/filter/pagination,
 * and permissions.
 *
 *   npm run test:communications
 *
 * Own backend on :5069. Content is linked by its Content Calendar id; the
 * content rows are created directly in the database, so no Google Sheet is needed.
 */
const { PrismaClient } = require('@prisma/client');
const { purgeActivityLogs } = require('./support/purgeActivity');
const bcrypt = require('bcryptjs');
const { startBackend } = require('./support/backendProcess');

const prisma = new PrismaClient();
const P = 'zzm_';

let BASE;
let passed = 0;
let failed = 0;
const check = (cond, m, extra) => {
  if (cond) { passed++; console.log('  PASS -', m); }
  else { failed++; console.log('  FAIL -', m, extra !== undefined ? ':: ' + JSON.stringify(extra).slice(0, 500) : ''); }
};

async function call(method, path, { token, body } = {}) {
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* empty */ }
  return { status: res.status, body: json, data: json?.data, text };
}

const TODAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
const day = (n) => new Date(Date.parse(`${TODAY}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const SHEET_BASE = 880000 + Math.floor(Math.random() * 9000);

async function cleanup() {
  const users = await prisma.user.findMany({ where: { username: { startsWith: P } }, select: { id: true } });
  const ids = users.map((u) => u.id);
  const clients = await prisma.client.findMany({ where: { name: { startsWith: 'ZZM' } }, select: { id: true } });
  const clientIds = clients.map((c) => c.id);
  await prisma.communication.deleteMany({ where: { clientId: { in: clientIds } } });
  await prisma.content.deleteMany({ where: { clientId: { in: clientIds } } });
  await prisma.task.deleteMany({ where: { clientId: { in: clientIds } } });
  await prisma.project.deleteMany({ where: { clientId: { in: clientIds } } });
  await purgeActivityLogs(prisma, { where: { OR: [{ userId: { in: ids } }, { description: { contains: 'ZZM' } }] } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
  await prisma.client.deleteMany({ where: { id: { in: clientIds } } });
}

async function makeUser(username, { dept = null, role = 'employee' } = {}) {
  const r = await prisma.role.findUniqueOrThrow({ where: { name: role } });
  const d = dept ? await prisma.department.findUniqueOrThrow({ where: { name: dept } }) : null;
  return prisma.user.create({
    data: { name: `ZZM ${username}`, username: P + username, email: `${P}${username}@sage.local`, passwordHash: await bcrypt.hash('Comm@12345', 12), roleId: r.id, departmentId: d?.id ?? null },
  });
}

(async () => {
  await cleanup();
  const backend = await startBackend({ port: 5069 });
  BASE = backend.base;

  try {
    const login = async (u) => (await call('POST', '/auth/login', { body: { identifier: P + u, password: 'Comm@12345' } })).data?.token;
    const boss = await makeUser('boss', { role: 'admin' });
    const kavi = await makeUser('kavi'); // project member for Client A
    const ravi = await makeUser('ravi'); // project member for Client A (other project)
    const outsider = await makeUser('outsider'); // no work at all
    const designer = await makeUser('designer', { dept: 'Graphic Design' });
    const A = await login('boss');
    const K = await login('kavi');
    const R = await login('ravi');
    const O = await login('outsider');

    const clientA = await prisma.client.create({ data: { name: 'ZZM Alpha Foods' } });
    const clientB = await prisma.client.create({ data: { name: 'ZZM Beta Motors' } });
    const projA1 = await prisma.project.create({ data: { name: 'ZZM Alpha Website', clientId: clientA.id, members: { create: [{ userId: kavi.id }] } } });
    const projA2 = await prisma.project.create({ data: { name: 'ZZM Alpha Ads', clientId: clientA.id, members: { create: [{ userId: ravi.id }] } } });
    const projB1 = await prisma.project.create({ data: { name: 'ZZM Beta Launch', clientId: clientB.id } });
    const contentA = await prisma.content.create({ data: { sheetRowId: SHEET_BASE + 1, clientId: clientA.id, contentTopic: 'ZZM Alpha Diwali post', platform: 'Instagram', designerId: designer.id } });
    const contentAKavi = await prisma.content.create({ data: { sheetRowId: SHEET_BASE + 2, clientId: clientA.id, contentTopic: 'ZZM Alpha Kavi post', platform: 'Facebook', assignedToId: kavi.id } });
    const contentB = await prisma.content.create({ data: { sheetRowId: SHEET_BASE + 3, clientId: clientB.id, contentTopic: 'ZZM Beta teaser' } });

    // =======================================================================
    console.log('\n[1] Create with every field (admin)');
    // =======================================================================
    const full = {
      clientId: clientA.id, projectId: projA1.id, contentId: contentA.sheetRowId,
      commType: 'whatsapp', commDate: day(-1), commTime: '14:45',
      message: 'Client asked for a brighter banner', notes: 'Shared mockups on WhatsApp group',
      followUpDate: day(2),
    };
    const c1 = await call('POST', '/communications', { token: A, body: full });
    const m1 = c1.data?.communication;
    check(c1.status === 201, 'admin logs a communication (201)', c1.body);
    check(m1.client.id === clientA.id && m1.project.id === projA1.id && m1.content.topic === 'ZZM Alpha Diwali post',
      'connected to client, project and content');
    check(m1.commType === 'whatsapp' && m1.commDate === day(-1) && m1.commTime === '14:45' && m1.followUpDate === day(2),
      'type, date, time and follow-up stored exactly', m1);
    check(m1.message === full.message && m1.notes === full.notes && m1.addedBy.id === boss.id, 'message, notes, added by');
    check(m1.content.id === contentA.sheetRowId && !c1.text.includes(`"id":${contentA.id},"topic"`), 'content referenced by its calendar id; internal content row id not exposed');
    check(m1.canEdit === true && m1.followUpDue === false, 'canEdit / followUpDue flags');

    for (const t of ['phone', 'email', 'meeting', 'other']) {
      const r = await call('POST', '/communications', { token: A, body: { clientId: clientB.id, commType: t, commDate: day(-3), message: `ZZM ${t} note` } });
      check(r.status === 201 && r.data.communication.commType === t && r.data.communication.project === null, `type ${t}; project/content optional`);
    }

    console.log('\n[2] Validation');
    for (const [label, body, code] of [
      ['missing client', { commType: 'phone', commDate: day(0), message: 'x' }],
      ['missing type', { clientId: clientA.id, commDate: day(0), message: 'x' }],
      ['unknown type', { clientId: clientA.id, commType: 'telegram', commDate: day(0), message: 'x' }],
      ['missing date', { clientId: clientA.id, commType: 'phone', message: 'x' }],
      ['impossible date', { clientId: clientA.id, commType: 'phone', commDate: '2026-02-30', message: 'x' }],
      ['bad time', { clientId: clientA.id, commType: 'phone', commDate: day(0), commTime: '25:10', message: 'x' }],
      ['no message and no notes', { clientId: clientA.id, commType: 'phone', commDate: day(0) }],
      ['follow-up before the date', { clientId: clientA.id, commType: 'phone', commDate: day(0), followUpDate: day(-1), message: 'x' }, 'INVALID_FOLLOW_UP'],
      ['project of another client', { clientId: clientA.id, projectId: projB1.id, commType: 'phone', commDate: day(0), message: 'x' }, 'PROJECT_CLIENT_MISMATCH'],
      ['content of another client', { clientId: clientA.id, contentId: contentB.sheetRowId, commType: 'phone', commDate: day(0), message: 'x' }, 'CONTENT_CLIENT_MISMATCH'],
      ['unknown content', { clientId: clientA.id, contentId: 999999999, commType: 'phone', commDate: day(0), message: 'x' }, 'INVALID_CONTENT'],
    ]) {
      const r = await call('POST', '/communications', { token: A, body });
      check(r.status === 400 && (!code || r.body.code === code), `${label} -> 400${code ? ` ${code}` : ''}`, r.body);
    }
    check((await call('POST', '/communications', { token: A, body: { clientId: 999999, commType: 'phone', commDate: day(0), message: 'x' } })).status === 404, 'unknown client -> 404');

    // =======================================================================
    console.log('\n[3] View and edit');
    // =======================================================================
    const v = await call('GET', `/communications/${m1.id}`, { token: A });
    check(v.status === 200 && v.data.communication.message === full.message, 'view one');
    const e1 = await call('PUT', `/communications/${m1.id}`, { token: A, body: { commType: 'meeting', commTime: '', notes: 'Met in person instead', followUpDate: null } });
    const u1 = e1.data?.communication;
    check(e1.status === 200 && u1.commType === 'meeting' && u1.commTime === null && u1.notes === 'Met in person instead' && u1.followUpDate === null,
      'edit type, clear time and follow-up, change notes', u1);
    check(u1.addedBy.id === boss.id && u1.project.id === projA1.id && u1.content.topic === 'ZZM Alpha Diwali post', 'author and links preserved');
    const moveClient = await call('PUT', `/communications/${m1.id}`, { token: A, body: { clientId: clientB.id } });
    check(moveClient.status === 400 && moveClient.body.code === 'PROJECT_CLIENT_MISMATCH', 'changing client while the project still belongs to the old one -> 400');
    const moveAll = await call('PUT', `/communications/${m1.id}`, { token: A, body: { clientId: clientB.id, projectId: projB1.id, contentId: null } });
    check(moveAll.status === 200 && moveAll.data.communication.client.id === clientB.id && moveAll.data.communication.content === null, 'moving client + project + clearing content together works');
    await call('PUT', `/communications/${m1.id}`, { token: A, body: { clientId: clientA.id, projectId: projA1.id, contentId: contentA.sheetRowId } });
    check((await call('PUT', `/communications/${m1.id}`, { token: A, body: {} })).status === 400, 'empty edit -> 400');
    check((await call('GET', '/communications/999999', { token: A })).status === 404, 'unknown id -> 404');

    // =======================================================================
    console.log('\n[4] Permissions');
    // =======================================================================
    // Kavi (member of Alpha Website) can see Client A's history — including records others logged.
    const kList = await call('GET', '/communications?limit=100', { token: K });
    const kClients = new Set(kList.data.communications.map((x) => x.client.id));
    check(kList.status === 200 && kClients.has(clientA.id) && !kClients.has(clientB.id), 'employee sees only communications for clients their work touches');
    check((await call('GET', `/communications/${m1.id}`, { token: K })).status === 200, 'employee can view a record for their client (logged by someone else)');
    const bRecord = (await call('GET', `/communications?clientId=${clientB.id}`, { token: A })).data.communications[0];
    check((await call('GET', `/communications/${bRecord.id}`, { token: K })).status === 404, 'record for another client -> 404');
    check((await call('GET', '/communications', { token: O })).data.pagination.total === 0, 'an employee with no client work sees nothing');

    const kc = await call('POST', '/communications', { token: K, body: { clientId: clientA.id, projectId: projA1.id, commType: 'phone', commDate: day(0), commTime: '10:00', message: 'ZZM Kavi called about the menu page', followUpDate: day(0) } });
    check(kc.status === 201 && kc.data.communication.addedBy.id === kavi.id, 'employee logs a communication for their client');
    check(kc.data.communication.followUpDue === true, 'follow-up due today is flagged');
    check((await call('POST', '/communications', { token: K, body: { clientId: clientB.id, commType: 'phone', commDate: day(0), message: 'x' } })).status === 404, 'employee cannot log for a client outside their work (404)');
    const otherProject = await call('POST', '/communications', { token: K, body: { clientId: clientA.id, projectId: projA2.id, commType: 'phone', commDate: day(0), message: 'x' } });
    check(otherProject.status === 400 && otherProject.body.code === 'INVALID_PROJECT', "employee cannot link a project of that client they aren't on", otherProject.body);
    const hiddenContent = await call('POST', '/communications', { token: K, body: { clientId: clientA.id, contentId: contentA.sheetRowId, commType: 'phone', commDate: day(0), message: 'x' } });
    check(hiddenContent.status === 400 && hiddenContent.body.code === 'INVALID_CONTENT', 'employee cannot link content they cannot see', hiddenContent.body);
    const ownContent = await call('POST', '/communications', { token: K, body: { clientId: clientA.id, contentId: contentAKavi.sheetRowId, commType: 'email', commDate: day(0), message: 'ZZM Sent caption options' } });
    check(ownContent.status === 201, 'employee can link content they own');

    const kId = kc.data.communication.id;
    check((await call('PUT', `/communications/${kId}`, { token: K, body: { notes: 'Called back at 4pm' } })).status === 200, 'author can edit their own record');
    const notAuthor = await call('PUT', `/communications/${m1.id}`, { token: K, body: { notes: 'hijack' } });
    check(notAuthor.status === 403 && notAuthor.body.code === 'NOT_AUTHOR', "employee cannot edit someone else's record (403)");
    check((await call('GET', `/communications/${m1.id}`, { token: K })).data.communication.canEdit === false, 'canEdit is false for them');
    check((await call('PUT', `/communications/${kId}`, { token: A, body: { notes: 'Admin corrected' } })).status === 200, "admin can edit an employee's record");
    const rList = await call('GET', '/communications?limit=100', { token: R });
    check(rList.data.communications.some((x) => x.id === kId), 'another employee on the same client sees the record');
    check((await call('PUT', `/communications/${kId}`, { token: R, body: { notes: 'x' } })).status === 403, '...but cannot edit it');
    check((await call('PUT', `/communications/${bRecord.id}`, { token: K, body: { notes: 'x' } })).status === 404, 'editing an out-of-scope record -> 404');
    check((await call('GET', '/communications')).status === 401, 'unauthenticated -> 401');

    // =======================================================================
    console.log('\n[5] Search, filter, pagination');
    // =======================================================================
    for (let i = 1; i <= 7; i += 1) {
      await call('POST', '/communications', { token: A, body: { clientId: clientA.id, commType: i % 2 ? 'email' : 'meeting', commDate: day(-10 - i), message: `ZZM bulk update ${i}` } });
    }
    const s = (q) => call('GET', `/communications?${q}`, { token: A }).then((r) => r.data);
    check((await s('search=brighter')).pagination.total === 1, 'search message');
    check((await s('search=Admin corrected')).pagination.total === 1, 'search notes');
    check((await s(`search=${encodeURIComponent('Beta Motors')}`)).pagination.total >= 4, 'search client name');
    check((await s('search=Alpha Website')).communications.every((x) => x.project?.name === 'ZZM Alpha Website'), 'search project name');
    check((await s('search=Kavi post')).pagination.total === 1, 'search content topic');
    const byType = await s(`type=email&clientId=${clientA.id}`);
    check(byType.communications.every((x) => x.commType === 'email') && byType.pagination.total === 5, 'filter type + client', byType.pagination);
    check((await s(`projectId=${projA1.id}`)).communications.every((x) => x.project.id === projA1.id), 'filter project');
    const byContent = await s(`contentId=${contentA.sheetRowId}`);
    check(byContent.pagination.total === 1 && byContent.communications[0].id === m1.id, 'filter by content (calendar id)');
    check((await s(`addedById=${kavi.id}`)).pagination.total === 2, 'filter added by');
    const range = await s(`clientId=${clientA.id}&from=${day(-14)}&to=${day(-12)}`);
    check(range.pagination.total === 3 && range.communications.every((x) => x.commDate >= day(-14) && x.commDate <= day(-12)), 'date range', range.pagination);
    check((await s('followUp=due')).communications.every((x) => x.followUpDue) && (await s('followUp=due')).communications.some((x) => x.id === kId), 'follow-ups due');
    const page = await s(`clientId=${clientA.id}&limit=4&page=2`);
    const page1 = await s(`clientId=${clientA.id}&limit=4&page=1`);
    check(page.communications.length === 4 && page.pagination.totalPages === 3 && page.pagination.hasPrev, 'pagination', page.pagination);
    check(page1.communications.every((x) => !page.communications.some((y) => y.id === x.id)), 'pages do not overlap');
    const dates = page1.communications.map((x) => `${x.commDate} ${x.commTime || ''}`);
    check(dates.every((d, i) => i === 0 || d <= dates[i - 1]), 'newest first (date, then time)', dates);
    const empFilter = await call('GET', `/communications?clientId=${clientB.id}`, { token: K });
    check(empFilter.data.pagination.total === 0, "an employee filtering by an out-of-scope client gets nothing, not someone else's records");
    check((await call('GET', '/communications?limit=500', { token: A })).status === 400, 'limit cap');

    // =======================================================================
    console.log('\n[6] Shown on client, project and content');
    // =======================================================================
    const client360 = await call('GET', `/clients/${clientA.id}/overview`, { token: A });
    check(client360.data.communications.some((x) => x.id === m1.id), 'Client 360° lists the communication');
    const projectDetail = await call('GET', `/projects/${projA1.id}/detail`, { token: A });
    check(projectDetail.data.communications.some((x) => x.id === m1.id) && !projectDetail.data.communications.some((x) => x.id === ownContent.data.communication.id),
      'project detail lists only communications linked to that project');
  } catch (e) {
    failed++;
    console.error('UNEXPECTED:', e);
  } finally {
    await cleanup().catch((e) => console.error('cleanup failed', e));
    await backend.stop();
    await prisma.$disconnect();
  }

  console.log(`\n================  ${passed} passed, ${failed} failed  ================\n`);
  if (failed) process.exitCode = 1;
})();
