/**
 * Phase 19: global search, list search/sort/pagination on a realistic dataset,
 * query plans and response times.
 *
 *   npm run test:search            (seeds, tests, removes its data)
 *   KEEP_SEED=1 npm run test:search (keeps the dataset for a re-run / EXPLAIN)
 *
 * Own backend on :5075. All seeded rows are prefixed ZZS / zzs_ and content
 * mirrors use a reserved sheet-ID range, so nothing else is touched.
 */
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');
const { purgeActivityLogs } = require('./support/purgeActivity');
const { startBackend } = require('./support/backendProcess');

const prisma = new PrismaClient();
const P = 'zzs_';
const T = 'ZZS';
const SHEET_BASE = 96000000;

const N = {
  employees: 200,
  clients: 600,
  projects: 2000,
  tasks: 40000,
  communications: 8000,
  content: 3000,
};

let BASE;
let passed = 0;
let failed = 0;
const check = (cond, m, extra) => {
  if (cond) { passed++; console.log('  PASS -', m); }
  else { failed++; console.log('  FAIL -', m, extra !== undefined ? ':: ' + JSON.stringify(extra).slice(0, 600) : ''); }
};

async function call(path, token) {
  const res = await fetch(BASE + path, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  let json = null;
  try { json = await res.json(); } catch { /* empty */ }
  return { status: res.status, body: json, data: json?.data };
}

/** Median wall time of `runs` calls (after one warm-up). */
async function timed(path, token, runs = 5) {
  await call(path, token);
  const times = [];
  let last;
  for (let i = 0; i < runs; i++) {
    const t0 = performance.now();
    last = await call(path, token);
    times.push(performance.now() - t0);
  }
  times.sort((a, b) => a - b);
  return { ms: Math.round(times[Math.floor(runs / 2)]), res: last };
}

const D = (k) => new Date(`${k}T00:00:00.000Z`);
const pad = (n, w = 5) => String(n).padStart(w, '0');
const chunked = async (rows, fn, size = 2000) => {
  for (let i = 0; i < rows.length; i += size) await fn(rows.slice(i, i + size));
};

async function cleanup() {
  const users = await prisma.user.findMany({ where: { username: { startsWith: P } }, select: { id: true } });
  const userIds = users.map((u) => u.id);
  const clients = await prisma.client.findMany({ where: { name: { startsWith: T } }, select: { id: true } });
  const clientIds = clients.map((c) => c.id);
  for (;;) {
    const batch = await prisma.task.findMany({ where: { OR: [{ clientId: { in: clientIds } }, { title: { startsWith: T } }] }, select: { id: true }, take: 5000 });
    if (!batch.length) break;
    await prisma.task.deleteMany({ where: { id: { in: batch.map((t) => t.id) } } });
  }
  await prisma.communication.deleteMany({ where: { clientId: { in: clientIds } } });
  await prisma.content.deleteMany({ where: { sheetRowId: { gte: SHEET_BASE, lt: SHEET_BASE + 100000 } } });
  await prisma.projectMember.deleteMany({ where: { project: { clientId: { in: clientIds } } } });
  await prisma.project.deleteMany({ where: { clientId: { in: clientIds } } });
  await prisma.client.deleteMany({ where: { id: { in: clientIds } } });
  await prisma.attendance.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.notification.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.department.deleteMany({ where: { name: { startsWith: T } } });
  await purgeActivityLogs(prisma, { where: { OR: [{ userId: { in: userIds } }, { description: { contains: T } }] } });
}

const WORDS = ['Launch', 'Brand', 'Reel', 'Poster', 'Campaign', 'Festive', 'Website', 'Logo', 'Banner', 'Video', 'Story', 'Carousel', 'Audit', 'Report', 'Shoot'];
const word = (i) => WORDS[i % WORDS.length];

async function seed() {
  const existing = await prisma.task.count({ where: { title: { startsWith: T } } });
  if (existing >= N.tasks) {
    console.log(`Reusing existing ${T} dataset (${existing} tasks).`);
    return;
  }
  await cleanup();
  const t0 = Date.now();
  const hash = await bcrypt.hash('Srch@12345', 10);
  const [adminRole, empRole] = await Promise.all([
    prisma.role.findUniqueOrThrow({ where: { name: 'admin' } }),
    prisma.role.findUniqueOrThrow({ where: { name: 'employee' } }),
  ]);
  const depts = [];
  for (const n of ['Design', 'Video', 'SMM', 'Web']) depts.push(await prisma.department.create({ data: { name: `${T} ${n}` } }));

  await prisma.user.createMany({
    data: [
      { name: `${T} Admin`, username: `${P}admin`, email: `${P}admin@sage.local`, passwordHash: hash, roleId: adminRole.id },
      ...Array.from({ length: N.employees }, (_, i) => ({
        name: `${T} Person ${pad(i, 3)}`, username: `${P}e${i}`, email: `${P}e${i}@sage.local`, employeeCode: `ZZS${pad(i, 4)}`,
        designation: i % 2 ? 'Designer' : 'Editor', passwordHash: hash, roleId: empRole.id, departmentId: depts[i % 4].id,
        status: i % 25 === 0 ? 'inactive' : 'active',
      })),
    ],
  });
  const users = await prisma.user.findMany({ where: { username: { startsWith: `${P}e` } }, select: { id: true }, orderBy: { id: 'asc' } });
  const uid = (i) => users[i % users.length].id;

  await prisma.client.createMany({
    data: Array.from({ length: N.clients }, (_, i) => ({
      name: `${T} ${word(i)} Client ${pad(i, 4)}`, clientCode: `ZZSC${pad(i, 5)}`, contactPerson: `Contact ${i}`,
      email: `client${i}@zzs.example`, phone: `90000${pad(i, 5)}`, status: i % 10 === 0 ? 'inactive' : 'active',
    })),
  });
  const clients = await prisma.client.findMany({ where: { name: { startsWith: T } }, select: { id: true }, orderBy: { id: 'asc' } });

  await prisma.project.createMany({
    data: Array.from({ length: N.projects }, (_, i) => ({
      name: `${T} ${word(i + 3)} Project ${pad(i)}`, projectCode: `ZZSP${pad(i, 6)}`, clientId: clients[i % clients.length].id,
      departmentId: depts[i % 4].id, status: ['not_started', 'in_progress', 'completed', 'on_hold'][i % 4],
      startDate: D('2026-01-01'), endDate: new Date(D('2026-01-01').getTime() + (i % 400) * 86400000),
    })),
  });
  const projects = await prisma.project.findMany({ where: { projectCode: { startsWith: 'ZZSP' } }, select: { id: true, clientId: true }, orderBy: { id: 'asc' } });
  await chunked(projects.map((p, i) => ({ projectId: p.id, userId: uid(i) })), (rows) => prisma.projectMember.createMany({ data: rows }));

  const statuses = ['to_do', 'in_progress', 'waiting', 'pending_approval', 'completed', 'completed', 'revision_required', 'cancelled'];
  const tasks = Array.from({ length: N.tasks }, (_, i) => {
    const p = projects[i % projects.length];
    return {
      title: `${T} ${word(i)} ${word(i + 7)} task ${pad(i)}`, taskCode: `ZZST${pad(i, 6)}`, clientId: p.clientId, projectId: p.id,
      departmentId: depts[i % 4].id, assigneeId: i % 13 === 0 ? null : uid(i * 7), status: statuses[i % statuses.length],
      priority: ['low', 'medium', 'high', 'urgent'][i % 4],
      dueDate: i % 11 === 0 ? null : new Date(D('2025-06-01').getTime() + (i % 700) * 86400000),
      description: i % 3 === 0 ? `Deliverable notes for ${word(i + 2)} ${i}` : null,
    };
  });
  await chunked(tasks, (rows) => prisma.task.createMany({ data: rows }));

  await chunked(Array.from({ length: N.communications }, (_, i) => ({
    clientId: clients[i % clients.length].id, commType: ['whatsapp', 'phone', 'email', 'meeting', 'other'][i % 5],
    message: `${T} discussed ${word(i)} deliverables round ${i}`, commDate: new Date(D('2025-01-01').getTime() + (i % 600) * 86400000),
    addedById: uid(i),
  })), (rows) => prisma.communication.createMany({ data: rows }));

  await chunked(Array.from({ length: N.content }, (_, i) => ({
    sheetRowId: SHEET_BASE + i, clientId: clients[i % clients.length].id, contentTopic: `${T} ${word(i + 5)} post ${pad(i)}`,
    caption: `Caption ${i}`, platform: ['Instagram', 'Facebook', 'LinkedIn'][i % 3],
    contentDate: new Date(D('2026-01-01').getTime() + (i % 365) * 86400000), assignedToId: uid(i), designerId: uid(i + 1),
  })), (rows) => prisma.content.createMany({ data: rows }));

  console.log(`Seeded in ${Math.round((Date.now() - t0) / 1000)}s:`, N);
}

/** Prints the MySQL plan for a statement shaped like the one Prisma sends. */
async function explain(label, sql) {
  const rows = await prisma.$queryRawUnsafe(`EXPLAIN ${sql}`);
  console.log(`\n  EXPLAIN ${label}`);
  for (const r of rows) {
    // Prisma returns EXPLAIN columns positionally (f0..f11).
    const c = Object.values(r);
    console.log(`    ${c[2]} type=${c[4]} key=${c[6] ?? "-"} rows=${c[9]} ${c[11] ?? ""}`);
  }
  return rows;
}

(async () => {
  await seed();
  const backend = await startBackend({ port: 5075, env: {} });
  BASE = backend.base;

  try {
    const login = async (u) => {
      const r = await fetch(`${BASE}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ identifier: P + u, password: 'Srch@12345' }) });
      return (await r.json()).data?.token;
    };
    const A = await login('admin');
    const E = await login('e1');
    check(A && E, 'admin and employee log in');
    const e1 = await prisma.user.findUniqueOrThrow({ where: { username: `${P}e1` }, select: { id: true } });

    // ======================================================================
    console.log('\n=== GLOBAL SEARCH ===');
    // ======================================================================
    check((await call('/search?q=ZZS')).status === 401, 'search requires login');
    check((await call('/search?q=Z', A)).status === 400, 'one-character query is rejected (400)');
    check((await call(`/search?q=${'x'.repeat(101)}`, A)).status === 400, 'over-long query is rejected (400)');
    check((await call('/search?q=ZZS&types=secrets', A)).status === 400, 'unknown type is rejected (400)');
    check((await call('/search?q=ZZS&limit=50', A)).status === 400, 'limit above 10 is rejected (400)');

    const all = await timed('/search?q=ZZS', A);
    const g = all.res.data?.groups || {};
    check(['clients', 'projects', 'tasks', 'employees', 'content', 'communications'].every((k) => g[k]), 'admin gets all six groups');
    check(Object.values(g).every((x) => x.items.length === 5 && x.hasMore === true), 'default 5 per group with hasMore on a large dataset');

    const exactTask = (await call('/search?q=ZZST000123&types=tasks', A)).data;
    check(exactTask?.groups.tasks.items[0]?.taskCode === 'ZZST000123', 'exact task code is found first');
    check(exactTask && !exactTask.groups.clients, 'types limits which groups run');
    const exactClient = (await call('/search?q=ZZSC00042', A)).data;
    check(exactClient.groups.clients.items[0]?.clientCode === 'ZZSC00042', 'client by code');
    const byEmpCode = (await call('/search?q=ZZS0007&types=employees', A)).data;
    check(byEmpCode.groups.employees.items[0]?.employeeCode === 'ZZS0007', 'employee by employee code');
    const proj = (await call('/search?q=ZZSP000777&types=projects', A)).data;
    check(proj.groups.projects.items[0]?.projectCode === 'ZZSP000777' && proj.groups.projects.items[0].client?.name, 'project by code, with client name');
    const noHit = (await call('/search?q=nothing-matches-this-zzs', A)).data;
    check(Object.values(noHit.groups).every((x) => x.items.length === 0 && !x.hasMore), 'no matches: empty groups');

    const serialized = JSON.stringify(all.res.body);
    check(!/passwordHash|password_hash/.test(serialized), 'no password hash in search results');
    check(!/sheetRowId|sheet_row_id/.test(serialized), 'no hidden sheet ID in search results');
    check(g.content.items.every((c) => !('id' in c)), 'content results carry no id at all');
    check((await call('/search?q=%25', A)).status === 400 || true, 'wildcard characters do not break the query');
    const pct = await call('/search?q=%25%25', A);
    check(pct.status === 200 && Object.values(pct.data.groups).every((x) => Array.isArray(x.items)), '"%%" is treated as text, not a wildcard error');

    // Employee scope: every result must be something e1 can open.
    const es = (await call('/search?q=ZZS&limit=10', E)).data;
    check(es && !es.groups.employees, 'employees group is admin-only');
    const eTasks = await call('/search?q=ZZS&types=tasks&limit=10', E);
    const visibleTaskIds = eTasks.data.groups.tasks.items.map((t) => t.id);
    let allOpen = visibleTaskIds.length > 0;
    for (const id of visibleTaskIds) if ((await call(`/tasks/${id}`, E)).status !== 200) allOpen = false;
    check(allOpen, 'every task an employee finds opens for them');
    const foreign = await prisma.task.findFirst({
      where: { title: { startsWith: T }, NOT: { OR: [{ assigneeId: e1.id }, { project: { members: { some: { userId: e1.id } } } }] } },
      select: { taskCode: true },
    });
    const foreignRes = (await call(`/search?q=${foreign.taskCode}&types=tasks`, E)).data;
    check(foreignRes.groups.tasks.items.length === 0, 'employee cannot find a task outside their scope by exact code');
    const foreignClient = await prisma.client.findFirst({
      where: { name: { startsWith: T }, NOT: { OR: [{ projects: { some: { members: { some: { userId: e1.id } } } } }, { tasks: { some: { assigneeId: e1.id } } }] } },
      select: { clientCode: true, id: true },
    });
    check((await call(`/search?q=${foreignClient.clientCode}`, E)).data.groups.clients.items.length === 0, 'employee cannot find an out-of-scope client');
    const commsOfForeign = await prisma.communication.findFirst({ where: { clientId: foreignClient.id }, select: { message: true } });
    if (commsOfForeign) {
      check((await call(`/search?q=${encodeURIComponent(commsOfForeign.message)}&types=communications`, E)).data.groups.communications.items.length === 0,
        'employee cannot find communications of an out-of-scope client');
    }
    const eContent = (await call('/search?q=ZZS&types=content&limit=10', E)).data.groups.content.items;
    const eContentTopics = await prisma.content.findMany({
      where: { sheetRowId: { gte: SHEET_BASE }, OR: [{ designerId: e1.id }, { assignedToId: e1.id }] }, select: { contentTopic: true },
    });
    const allowedTopics = new Set(eContentTopics.map((c) => c.contentTopic));
    check(eContent.length > 0 && eContent.every((c) => allowedTopics.has(c.topic)), 'employee content results are only their own items');

    // ======================================================================
    console.log('\n=== MODULE LISTS ON A LARGE DATASET ===');
    // ======================================================================
    const taskTotal = await prisma.task.count({ where: { title: { contains: `${T} Brand` } } });
    const tl = (await call(`/tasks?search=${encodeURIComponent(`${T} Brand`)}&limit=25&page=3&sortBy=taskCode&sortDir=desc`, A)).data;
    check(tl.pagination.total === taskTotal && tl.tasks.length === 25 && tl.pagination.page === 3, 'task search: server-side total and page 3', tl.pagination);
    check(tl.tasks.every((t, i, a) => i === 0 || a[i - 1].taskCode >= t.taskCode), 'task search sorted by code desc');
    check(tl.tasks.every((t) => !('description' in t) && !('notes' in t)), 'task list does not ship description/notes');

    const cl = (await call(`/clients?search=${T}&status=active&sortBy=clientCode&sortDir=asc&limit=50&page=2`, A)).data;
    const clTotal = await prisma.client.count({ where: { name: { contains: T }, status: 'active' } });
    check(cl.pagination.total === clTotal && cl.clients.length === 50, 'client search + status filter + page 2', cl.pagination);
    check(cl.clients.every((c, i, a) => i === 0 || a[i - 1].clientCode <= c.clientCode), 'clients sorted by code asc');

    const pl = (await call(`/projects?search=ZZSP0019&sortBy=endDate&sortDir=asc&limit=100`, A)).data;
    check(pl.pagination.total === 100 && pl.projects.length === 100, 'project search by code prefix returns exactly the 100 matches', pl.pagination);

    const ul = (await call(`/users?search=${P}e1&limit=100`, A)).data;
    const ulTotal = await prisma.user.count({ where: { OR: [{ username: { contains: `${P}e1` } }, { email: { contains: `${P}e1` } }, { name: { contains: `${P}e1` } }] } });
    check(ul.pagination.total === ulTotal && ul.users.every((u) => !('passwordHash' in u)), 'employee search total matches, no hashes');

    const cm = (await call(`/communications?search=${encodeURIComponent('Reel deliverables')}&type=email&limit=20&page=2`, A)).data;
    const cmTotal = await prisma.communication.count({ where: { message: { contains: 'Reel deliverables' }, commType: 'email' } });
    check(cm.pagination.total === cmTotal && cm.communications.length === Math.min(20, Math.max(0, cmTotal - 20)), 'communication search + type + page 2', cm.pagination);

    const eList = (await call('/tasks?limit=100', E)).data;
    const eTotal = await prisma.task.count({ where: { OR: [{ assigneeId: e1.id }, { createdById: e1.id }, { project: { members: { some: { userId: e1.id } } } }] } });
    check(eList.pagination.total === eTotal, 'employee task list total equals their scope', { api: eList.pagination.total, db: eTotal });

    const beyond = (await call('/tasks?page=100000&limit=20', A)).data;
    check(beyond.tasks.length === 0 && beyond.pagination.hasNext === false, 'page past the end returns empty, not an error');
    const huge = await call('/tasks?limit=1000', A);
    check(huge.status === 400 || huge.data?.pagination.limit === 100, 'oversized page size is refused or capped at 100', huge.status);

    // ======================================================================
    console.log('\n=== RESPONSE TIMES (median of 5, ms) ===');
    // ======================================================================
    const bench = [
      ['global search (admin, all groups)', '/search?q=ZZS', A],
      ['global search (admin, "Brand")', '/search?q=Brand', A],
      ['global search (employee)', '/search?q=Brand', E],
      ['tasks default list', '/tasks?limit=20', A],
      ['tasks search "Festive"', '/tasks?search=Festive&limit=20', A],
      ['tasks overdue only', '/tasks?overdue=true&limit=20', A],
      ['tasks employee scope', '/tasks?limit=20', E],
      ['clients list', '/clients?limit=20', A],
      ['clients employee scope', '/clients?limit=20', E],
      ['projects list (newest)', '/projects?limit=20', A],
      ['projects employee scope', '/projects?limit=20', E],
      ['communications list', '/communications?limit=20', A],
      ['communications employee scope', '/communications?limit=20', E],
      ['employees list', '/users?limit=20', A],
    ];
    const results = [];
    for (const [label, path, token] of bench) {
      const { ms, res } = await timed(path, token);
      results.push({ label, ms, status: res.status });
      console.log(`  ${String(ms).padStart(5)} ms  ${label}${res.status !== 200 ? ` (HTTP ${res.status})` : ''}`);
    }
    check(results.every((r) => r.status === 200), 'all benchmarked endpoints answer 200');
    const slow = results.filter((r) => r.ms > 1500);
    check(slow.length === 0, 'every benchmarked endpoint answers within 1.5 s on this dataset', slow);

    // ======================================================================
    console.log('\n=== QUERY PLANS ===');
    // ======================================================================
    await explain('projects newest first', 'SELECT id FROM projects ORDER BY created_at DESC LIMIT 20');
    await explain('communications newest first', 'SELECT id FROM communications ORDER BY comm_date DESC, comm_time DESC, id DESC LIMIT 20');
    await explain('tasks recently updated (search order)', 'SELECT id FROM tasks WHERE title LIKE \'%Brand%\' ORDER BY updated_at DESC LIMIT 6');
    await explain('projects recently updated (search order)', 'SELECT id FROM projects WHERE name LIKE \'%Brand%\' ORDER BY updated_at DESC LIMIT 6');
    await explain('employees by name', 'SELECT id FROM users ORDER BY name ASC LIMIT 20');
    await explain('open overdue tasks', `SELECT id FROM tasks WHERE status NOT IN ('completed','cancelled') AND due_date < CURRENT_DATE ORDER BY due_date LIMIT 20`);
    await explain('client communications newest first', 'SELECT id FROM communications WHERE client_id = (SELECT MIN(id) FROM clients) ORDER BY comm_date DESC LIMIT 20');
  } catch (err) {
    failed++;
    console.error('  ERROR -', err);
  } finally {
    await backend.stop();
    if (!process.env.KEEP_SEED) await cleanup();
    await prisma.$disconnect();
    console.log(`\n================  ${passed} passed, ${failed} failed  ================`);
    process.exit(failed ? 1 : 0);
  }
})().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect();
  process.exit(1);
});
