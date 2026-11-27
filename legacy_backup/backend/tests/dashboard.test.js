/**
 * Employee dashboard tests — multiple employees, different assignments.
 * Setup is written straight to the database so statuses, completion times and
 * due times are exact; everything asserted is read back over HTTP.
 *
 *   npm run test:dashboard
 */
const { PrismaClient } = require('@prisma/client');
const { purgeActivityLogs } = require('./support/purgeActivity');
const bcrypt = require('bcryptjs');

const BASE = 'http://localhost:5000/api';
const prisma = new PrismaClient();
const P = 'ZZD';

let passed = 0;
let failed = 0;
const check = (cond, m, extra) => {
  if (cond) { passed++; console.log('  PASS -', m); }
  else { failed++; console.log('  FAIL -', m, extra !== undefined ? ':: ' + JSON.stringify(extra).slice(0, 400) : ''); }
};

async function call(path, token) {
  const res = await fetch(BASE + path, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  let json = null;
  try { json = await res.json(); } catch { /* empty */ }
  return { status: res.status, body: json, data: json?.data };
}

const DAY = 86400000;
const todayUtc = () => { const n = new Date(); return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate())); };
const day = (offset) => new Date(todayUtc().getTime() + offset * DAY);
const key = (d) => d.toISOString().slice(0, 10);
const time = (hhmm) => new Date(`1970-01-01T${hhmm}:00.000Z`);
const titles = (list) => list.tasks.map((t) => t.title.replace(`${P} `, ''));

async function cleanup() {
  const tasks = await prisma.task.findMany({ where: { title: { startsWith: P } }, select: { id: true } });
  await prisma.task.deleteMany({ where: { id: { in: tasks.map((t) => t.id) } } });
  await prisma.project.deleteMany({ where: { name: { startsWith: P } } });
  await prisma.client.deleteMany({ where: { name: { startsWith: P } } });
  await prisma.user.deleteMany({ where: { username: { startsWith: 'zzd_' } } });
  await purgeActivityLogs(prisma, { where: { OR: [{ description: { contains: 'ZZD' } }, { description: { contains: 'zzd_' } }] } });
}

async function employee(username) {
  const role = await prisma.role.findUniqueOrThrow({ where: { name: 'employee' } });
  const user = await prisma.user.create({
    data: { name: `${P} ${username}`, username, email: `${username}@sage.local`, passwordHash: await bcrypt.hash('Emp@12345', 12), roleId: role.id },
  });
  const res = await fetch(`${BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: username, password: 'Emp@12345' }),
  });
  return { user, token: (await res.json()).data.token };
}

(async () => {
  await cleanup();

  const adminRes = await fetch(`${BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: process.env.SEED_ADMIN_USERNAME || 'admin', password: process.env.SEED_ADMIN_PASSWORD }),
  });
  const adminToken = (await adminRes.json()).data?.token;
  if (!adminToken) { console.error('Cannot log in as admin'); process.exit(1); }

  const A = await employee('zzd_anu');
  const B = await employee('zzd_bala');
  const C = await employee('zzd_chitra');

  const client = await prisma.client.create({ data: { name: `${P} Client` } });
  const project = await prisma.project.create({
    data: { name: `${P} Project`, clientId: client.id, members: { create: [{ userId: A.user.id }, { userId: B.user.id }] } },
  });

  const make = (title, assignee, fields) =>
    prisma.task.create({
      data: { title: `${P} ${title}`, clientId: client.id, projectId: project.id, assigneeId: assignee?.user.id ?? null, ...fields },
    });

  // --- Anu (A): a full spread of cases ---
  await make('A1 urgent today 10:00 todo', A, { priority: 'urgent', dueDate: day(0), dueTime: time('10:00'), status: 'to_do' });
  await make('A2 urgent today 09:00 inprog', A, { priority: 'urgent', dueDate: day(0), dueTime: time('09:00'), status: 'in_progress' });
  await make('A3 high today notime waiting', A, { priority: 'high', dueDate: day(0), status: 'waiting' });
  await make('A4 medium yesterday todo', A, { priority: 'medium', dueDate: day(-1), status: 'to_do' });
  await make('A5 low 3days-ago revision', A, { priority: 'low', dueDate: day(-3), status: 'revision_required' });
  await make('A6 medium in2days inprog', A, { priority: 'medium', dueDate: day(2), status: 'in_progress' });
  await make('A7 high in10days approval', A, { priority: 'high', dueDate: day(10), status: 'pending_approval' });
  await make('A8 medium nodate todo', A, { priority: 'medium', status: 'to_do' });
  await make('A9 completed yesterday', A, { priority: 'urgent', dueDate: day(0), status: 'completed', completedAt: new Date(Date.now() - DAY) });
  await make('A10 completed 20 days ago', A, { priority: 'high', status: 'completed', completedAt: new Date(Date.now() - 20 * DAY) });
  await make('A11 cancelled today', A, { priority: 'urgent', dueDate: day(0), status: 'cancelled' });

  // --- Bala (B): overlapping project, different work ---
  await make('B1 urgent today 08:00', B, { priority: 'urgent', dueDate: day(0), dueTime: time('08:00'), status: 'to_do' });
  await make('B2 created by Anu for Bala', B, { priority: 'medium', status: 'to_do', createdById: A.user.id });

  // --- unassigned task in the shared project ---
  await make('X1 unassigned in shared project', null, { priority: 'urgent', dueDate: day(0), status: 'to_do' });

  const today = key(day(0));

  // =========================================================================
  console.log('\n[1] Anu — workload summary');
  const a = (await call(`/dashboard/me?today=${today}`, A.token)).data;
  check(a?.today === today, `dashboard computed for ${today}`);
  check(JSON.stringify(a?.summary) === JSON.stringify({ pending: 6, inProgress: 2, dueToday: 3, overdue: 2, total: 8 }),
    'summary = pending 6, in progress 2, due today 3, overdue 2, total 8', a?.summary);

  console.log('\n[2] Anu — each section holds the right tasks, in priority -> date -> time order');
  check(JSON.stringify(titles(a.dueToday)) === JSON.stringify(['A2 urgent today 09:00 inprog', 'A1 urgent today 10:00 todo', 'A3 high today notime waiting']),
    'due today: A2 (urgent 09:00), A1 (urgent 10:00), A3 (high, no time)', titles(a.dueToday));
  check(JSON.stringify(titles(a.overdue)) === JSON.stringify(['A4 medium yesterday todo', 'A5 low 3days-ago revision']),
    'overdue: A4 (medium) before A5 (low), even though A5 is older', titles(a.overdue));
  check(JSON.stringify(titles(a.highPriority)) === JSON.stringify(['A2 urgent today 09:00 inprog', 'A1 urgent today 10:00 todo', 'A3 high today notime waiting', 'A7 high in10days approval']),
    'high priority: urgent before high, then by date and time', titles(a.highPriority));
  check(JSON.stringify(titles(a.pending)) === JSON.stringify(['A1 urgent today 10:00 todo', 'A3 high today notime waiting', 'A7 high in10days approval', 'A4 medium yesterday todo', 'A8 medium nodate todo', 'A5 low 3days-ago revision']),
    'pending: excludes in-progress; undated A8 sorts after dated A4', titles(a.pending));
  check(JSON.stringify(titles(a.upcoming)) === JSON.stringify(['A6 medium in2days inprog']),
    'upcoming (next 7 days): A6 only; A7 at +10 days is outside the window', titles(a.upcoming));
  check(JSON.stringify(titles(a.recentlyCompleted)) === JSON.stringify(['A9 completed yesterday']),
    'recently completed: A9 only; A10 (20 days ago) excluded', titles(a.recentlyCompleted));

  console.log('\n[3] Anu — nothing she is not assigned');
  const allA = [...a.dueToday.tasks, ...a.overdue.tasks, ...a.highPriority.tasks, ...a.pending.tasks, ...a.upcoming.tasks, ...a.recentlyCompleted.tasks];
  check(allA.every((t) => t.title.startsWith(`${P} A`)), 'every task shown is one of Anu’s', allA.map((t) => t.title).filter((x) => !x.startsWith(`${P} A`)));
  check(!allA.some((t) => t.title.includes('A11')), 'cancelled task never appears');
  check(!allA.some((t) => t.title.includes('X1')), 'unassigned task in her own project does not appear');
  check(!allA.some((t) => t.title.includes('B2')), 'a task she created for Bala does not appear on her dashboard');

  console.log('\n[4] Bala — different assignments, same project');
  const b = (await call(`/dashboard/me?today=${today}`, B.token)).data;
  check(JSON.stringify(b?.summary) === JSON.stringify({ pending: 2, inProgress: 0, dueToday: 1, overdue: 0, total: 2 }),
    'summary = pending 2, due today 1, total 2', b?.summary);
  check(JSON.stringify(titles(b.pending)) === JSON.stringify(['B1 urgent today 08:00', 'B2 created by Anu for Bala']), 'Bala sees B1 then B2', titles(b.pending));
  const allB = [...b.dueToday.tasks, ...b.pending.tasks, ...b.highPriority.tasks, ...b.overdue.tasks, ...b.upcoming.tasks, ...b.recentlyCompleted.tasks];
  check(allB.every((t) => t.title.startsWith(`${P} B`)), 'none of Anu’s tasks leak to Bala');

  console.log('\n[5] Chitra — no assignments');
  const c = (await call(`/dashboard/me?today=${today}`, C.token)).data;
  check(JSON.stringify(c?.summary) === JSON.stringify({ pending: 0, inProgress: 0, dueToday: 0, overdue: 0, total: 0 }), 'all counts zero', c?.summary);
  check(['dueToday', 'overdue', 'highPriority', 'pending', 'upcoming', 'recentlyCompleted'].every((k) => c[k].tasks.length === 0), 'all sections empty');

  console.log('\n[6] Admin sees their OWN dashboard, not everyone’s work');
  const ad = (await call(`/dashboard/me?today=${today}`, adminToken)).data;
  const adTasks = [...ad.dueToday.tasks, ...ad.pending.tasks, ...ad.overdue.tasks, ...ad.highPriority.tasks, ...ad.upcoming.tasks];
  check(!adTasks.some((t) => t.title.startsWith(P)), 'no employee tasks on the admin’s personal dashboard');

  console.log('\n[7] Live changes are reflected');
  const a1 = await prisma.task.findFirst({ where: { title: { contains: 'A1 urgent' } } });
  const statusRes = await fetch(`${BASE}/tasks/${a1.id}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${A.token}` },
    body: JSON.stringify({ status: 'completed' }),
  });
  check(statusRes.status === 200, 'Anu completes A1 through the task API');
  const a2 = (await call(`/dashboard/me?today=${today}`, A.token)).data;
  check(a2.summary.dueToday === 2 && a2.summary.total === 7 && a2.summary.pending === 5, 'A1 leaves due today / pending / total', a2.summary);
  check(titles(a2.recentlyCompleted)[0] === 'A1 urgent today 10:00 todo', 'A1 is now first in recently completed', titles(a2.recentlyCompleted));

  await prisma.task.updateMany({ where: { title: { contains: 'B1 urgent' } }, data: { assigneeId: A.user.id } });
  const a3 = (await call(`/dashboard/me?today=${today}`, A.token)).data;
  const b3 = (await call(`/dashboard/me?today=${today}`, B.token)).data;
  check(titles(a3.dueToday)[0] === 'B1 urgent today 08:00' && !titles(b3.dueToday).includes('B1 urgent today 08:00'),
    'reassigning B1 to Anu moves it to her dashboard (first: urgent 08:00) and off Bala’s');

  console.log('\n[8] The "today" parameter');
  const tomorrow = (await call(`/dashboard/me?today=${key(day(1))}`, A.token)).data;
  check(tomorrow.summary.dueToday === 0 && tomorrow.summary.overdue === 5,
    "with tomorrow's date, today's tasks become overdue (timezone correction works)", tomorrow.summary);
  const far = await call('/dashboard/me?today=2020-01-01', A.token);
  check(far.status === 400, 'a date far from now is rejected (400)');
  const junk = await call('/dashboard/me?today=yesterday', A.token);
  check(junk.status === 400, 'a malformed date is rejected (400)');
  const noParam = await call('/dashboard/me', A.token);
  check(noParam.status === 200 && noParam.data.today, 'without the parameter the server date is used');

  console.log('\n[9] Access');
  const unauth = await call('/dashboard/me');
  check(unauth.status === 401, 'unauthenticated -> 401');
  const otherUser = await call(`/dashboard/${B.user.id}`, A.token);
  check(otherUser.status === 404, 'there is no endpoint to request another user’s dashboard (404)');

  await cleanup();
  console.log(`\n================  ${passed} passed, ${failed} failed  ================\n`);
  if (failed) process.exitCode = 1;
})()
  .catch(async (e) => {
    console.error('UNEXPECTED:', e);
    process.exitCode = 1;
    await cleanup().catch(() => {});
  })
  .finally(() => prisma.$disconnect());
