/**
 * Phases 16–18: admin dashboard accuracy, monthly reports, report export.
 *
 *   npm run test:reports
 *
 * Own backend on :5073 with uncompressed PDFs (REPORT_PDF_COMPRESS=false) so
 * the PDF text can be checked. Report fixtures use fixed PAST months that only
 * the test's own employees/clients/department touch, so counts are exact.
 * Dashboard figures are global, so they are checked as before/after deltas.
 */
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');
const ExcelJS = require('exceljs');
const { purgeActivityLogs } = require('./support/purgeActivity');
const { startBackend } = require('./support/backendProcess');

const prisma = new PrismaClient();
const P = 'zzr_';
const T = 'ZZR';
const SHEET_SENTINEL = 97531001;

let BASE;
let passed = 0;
let failed = 0;
const check = (cond, m, extra) => {
  if (cond) { passed++; console.log('  PASS -', m); }
  else { failed++; console.log('  FAIL -', m, extra !== undefined ? ':: ' + JSON.stringify(extra).slice(0, 600) : ''); }
};

async function call(method, path, { token, body, raw = false } = {}) {
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  if (raw) return { status: res.status, headers: res.headers, buffer: Buffer.from(await res.arrayBuffer()) };
  let json = null;
  try { json = await res.json(); } catch { /* empty */ }
  return { status: res.status, body: json, data: json?.data };
}

const TODAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
const day = (n) => new Date(Date.parse(`${TODAY}T00:00:00Z`) + n * 86400000);
const D = (k) => new Date(`${k}T00:00:00.000Z`);
const ist = (k, hhmm) => new Date(`${k}T${hhmm}:00+05:30`);

// Fixed past months reserved for this test's own subjects.
const MONTH = '2025-03'; // fully populated
const EMPTY_MONTH = '2024-01';
const LARGE_MONTH = '2025-04';

/** Decodes the text operators of an uncompressed pdfkit PDF. */
function pdfText(buf) {
  const src = buf.toString('latin1');
  const out = [];
  for (const m of src.matchAll(/<([0-9a-fA-F]+)>/g)) {
    const hex = m[1];
    if (hex.length % 2) continue;
    let s = '';
    for (let i = 0; i < hex.length; i += 2) s += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16));
    out.push(s);
  }
  return out.join('');
}
/** Page count from the page tree's /Count (counting "/Type /Page" also matches other objects). */
const pdfPages = (buf) => Math.max(0, ...[...buf.toString('latin1').matchAll(/\/Type \/Pages[\s\S]*?\/Count (\d+)/g)].map((m) => Number(m[1])));

async function cleanup() {
  const users = await prisma.user.findMany({ where: { username: { startsWith: P } }, select: { id: true } });
  const ids = users.map((u) => u.id);
  const clients = await prisma.client.findMany({ where: { name: { startsWith: T } }, select: { id: true } });
  const clientIds = clients.map((c) => c.id);
  const depts = await prisma.department.findMany({ where: { name: { startsWith: T } }, select: { id: true } });
  const tasks = await prisma.task.findMany({ where: { OR: [{ clientId: { in: clientIds } }, { assigneeId: { in: ids } }, { departmentId: { in: depts.map((d) => d.id) } }, { title: { startsWith: T } }] }, select: { id: true } });
  const taskIds = tasks.map((t) => t.id);
  for (let i = 0; i < taskIds.length; i += 1000) {
    const chunk = taskIds.slice(i, i + 1000);
    await prisma.task.updateMany({ where: { parentTaskId: { in: chunk } }, data: { parentTaskId: null } });
    await prisma.task.deleteMany({ where: { id: { in: chunk } } });
  }
  await prisma.revision.deleteMany({ where: { content: { clientId: { in: clientIds } } } });
  await prisma.communication.deleteMany({ where: { clientId: { in: clientIds } } });
  await prisma.content.deleteMany({ where: { OR: [{ clientId: { in: clientIds } }, { sheetRowId: { gte: SHEET_SENTINEL, lt: SHEET_SENTINEL + 100 } }] } });
  await prisma.project.deleteMany({ where: { clientId: { in: clientIds } } });
  await prisma.client.deleteMany({ where: { id: { in: clientIds } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
  await prisma.department.deleteMany({ where: { id: { in: depts.map((d) => d.id) } } });
  await purgeActivityLogs(prisma, { where: { OR: [{ description: { contains: T } }, { description: { contains: P } }] } });
}

async function makeUser(username, { role = 'employee', departmentId = null, employeeCode = null } = {}) {
  const r = await prisma.role.findUniqueOrThrow({ where: { name: role } });
  return prisma.user.create({
    data: {
      name: `${T} ${username}`, username: P + username, email: `${P}${username}@sage.local`, employeeCode,
      passwordHash: await bcrypt.hash('Rep@12345', 12), roleId: r.id, departmentId, joiningDate: D('2024-01-01'),
    },
  });
}

(async () => {
  await cleanup();
  const backend = await startBackend({ port: 5073, env: { REPORT_PDF_COMPRESS: 'false', WEEKLY_OFF_DAYS: '0' } });
  BASE = backend.base;

  try {
    const login = async (u) => (await call('POST', '/auth/login', { body: { identifier: P + u, password: 'Rep@12345' } })).data?.token;
    const dept = await prisma.department.create({ data: { name: `${T} Studio` } });
    const otherDept = await prisma.department.create({ data: { name: `${T} Other` } });
    const boss = await makeUser('boss', { role: 'admin' });
    const kavya = await makeUser('kavya', { departmentId: dept.id, employeeCode: 'ZZR001' });
    const arun = await makeUser('arun', { departmentId: dept.id, employeeCode: 'ZZR002' });
    const outsider = await makeUser('outsider', { departmentId: otherDept.id, employeeCode: 'ZZR003' });
    const A = await login('boss');
    const K = await login('kavya');

    // =======================================================================
    console.log('\n=== PHASE 16 — ADMIN DASHBOARD ACCURACY ===');
    // =======================================================================
    const before = (await call('GET', '/dashboard/admin', { token: A })).data;
    check(before && before.kpis && typeof before.kpis.totalClients === 'number', 'dashboard loads with KPI numbers');

    const clientA = (await call('POST', '/clients', { token: A, body: { name: `${T} Dash Client` } })).data.client;
    const clientB = await prisma.client.create({ data: { name: `${T} Dash Client 2`, status: 'inactive' } });
    const projActive = await prisma.project.create({ data: { name: `${T} Active`, clientId: clientA.id, status: 'in_progress', departmentId: dept.id, endDate: day(5) } });
    await prisma.project.create({ data: { name: `${T} Done`, clientId: clientA.id, status: 'completed', departmentId: dept.id } });
    await prisma.project.create({ data: { name: `${T} Cancelled`, clientId: clientA.id, status: 'cancelled' } });

    const mk = (title, extra) => prisma.task.create({ data: { title: `${T} ${title}`, clientId: clientA.id, projectId: projActive.id, ...extra } });
    await mk('due today urgent', { assigneeId: kavya.id, status: 'to_do', priority: 'urgent', dueDate: day(0) });
    await mk('due today low', { assigneeId: kavya.id, status: 'in_progress', priority: 'low', dueDate: day(0) });
    await mk('overdue', { assigneeId: kavya.id, status: 'waiting', dueDate: day(-3) });
    await mk('overdue in progress', { assigneeId: arun.id, status: 'in_progress', dueDate: day(-1) });
    await mk('awaiting approval', { assigneeId: arun.id, status: 'pending_approval', dueDate: day(4), createdById: boss.id });
    await mk('upcoming', { assigneeId: arun.id, status: 'to_do', dueDate: day(6) });
    await mk('done this month', { assigneeId: kavya.id, status: 'completed', dueDate: day(-2), completedAt: new Date() });
    await mk('cancelled overdue', { assigneeId: kavya.id, status: 'cancelled', dueDate: day(-5) });
    await mk('unassigned dept task', { departmentId: dept.id, status: 'to_do', dueDate: day(10) });
    await prisma.content.create({ data: { sheetRowId: SHEET_SENTINEL, clientId: clientA.id, contentTopic: `${T} Awaiting client`, status: 'final_review', assignedToId: kavya.id } });
    await prisma.content.create({ data: { sheetRowId: SHEET_SENTINEL + 1, clientId: clientA.id, contentTopic: `${T} Planning only`, status: 'planning' } });

    const after = (await call('GET', '/dashboard/admin', { token: A })).data;
    const delta = (k) => after.kpis[k] - before.kpis[k];
    const expected = {
      totalClients: 2, activeClients: 1, activeProjects: 1, completedProjects: 1, totalTasks: 9,
      pendingTasks: 5, // to_do x3, waiting, pending_approval
      overdueTasks: 2, tasksDueToday: 2, pendingApprovalTasks: 1, pendingApprovalContent: 1, pendingApprovals: 2,
      // The test users were created before the first snapshot, so no change here.
      activeEmployees: 0,
    };
    for (const [k, v] of Object.entries(expected)) check(delta(k) === v, `KPI ${k}: +${v}`, { before: before.kpis[k], after: after.kpis[k] });
    check(after.kpis.activeEmployees === await prisma.user.count({ where: { status: 'active' } }), 'KPI activeEmployees equals the live count of active users');

    const todayTitles = after.todaysTasks.tasks.filter((t) => t.title.startsWith(T)).map((t) => t.title);
    check(JSON.stringify(todayTitles) === JSON.stringify([`${T} due today urgent`, `${T} due today low`]), "today's tasks: ours, urgent first", todayTitles);
    check(after.upcomingDeadlines.tasks.some((t) => t.title === `${T} upcoming`) && !after.upcomingDeadlines.tasks.some((t) => t.title === `${T} due today urgent`), 'upcoming deadlines: next 7 days, excluding today');
    check(after.upcomingDeadlines.projects.some((p) => p.name === `${T} Active`), 'upcoming deadlines: project ending within 14 days');
    check(after.pendingApprovals.tasks.some((t) => t.title === `${T} awaiting approval`), 'pending approvals: the task');
    const pendingContent = after.pendingApprovals.content.find((c) => c.topic === `${T} Awaiting client`);
    check(pendingContent && !('id' in pendingContent) && !('sheetRowId' in pendingContent), 'pending approvals: the content, without any content id');
    check(after.recentActivity.some((a) => a.action === 'CREATE_CLIENT' && a.description.includes(`${T} Dash Client`)), 'recent activity includes the client just created');

    const deptRow = after.departmentOverview.find((d) => d.name === `${T} Studio`);
    // Tasks without their own department count towards the assignee's: Kavya 3 + Arun 3 open, plus 1 tagged to Studio.
    check(deptRow && deptRow.employees === 2 && deptRow.totalTasks === 9 && deptRow.pendingTasks === 5 && deptRow.completedTasks === 1 && deptRow.openTasks === 7 && deptRow.overdue === 2 && deptRow.dueToday === 2 && deptRow.inProgress === 2 && deptRow.completedThisMonth === 1 && deptRow.activeProjects === 1,
      'department overview includes task totals, pending and completed counts', deptRow);
    // Assigned tasks without their own department count towards the assignee's department.
    const kRow = after.employeeWorkload.find((e) => e.id === kavya.id);
    const aRow = after.employeeWorkload.find((e) => e.id === arun.id);
    check(kRow && kRow.open === 3 && kRow.dueToday === 2 && kRow.overdue === 1 && kRow.inProgress === 1 && kRow.completedThisMonth === 1, 'employee workload (Kavya): 3 open, 2 due today, 1 overdue, 1 in progress, 1 completed this month', kRow);
    check(aRow && aRow.open === 3 && aRow.overdue === 1 && aRow.pending === 2, 'employee workload (Arun): 3 open, 1 overdue, 2 pending', aRow);
    // A task's own department wins over its assignee's.
    await mk('tagged other dept', { assigneeId: kavya.id, departmentId: otherDept.id, status: 'to_do', dueDate: day(8) });
    const after2 = (await call('GET', '/dashboard/admin', { token: A })).data;
    const studio2 = after2.departmentOverview.find((d) => d.name === `${T} Studio`);
    const other2 = after2.departmentOverview.find((d) => d.name === `${T} Other`);
    check(studio2.openTasks === 7 && other2.openTasks === 1 && after2.employeeWorkload.find((x) => x.id === kavya.id).open === 4,
      "a task tagged to another department counts there, while still on the assignee's workload", { studio: studio2.openTasks, other: other2?.openTasks });
    const studioOpen = after.employeeWorkload.filter((e) => [kavya.id, arun.id].includes(e.id)).reduce((s, e) => s + e.open, 0);
    check(studioOpen === 6, 'workload totals across the two employees = 6 open');

    check((await call('GET', '/dashboard/admin', { token: K })).status === 403, 'employee cannot open the admin dashboard (403)');
    check((await call('GET', '/dashboard/admin')).status === 401, 'unauthenticated -> 401');

    // =======================================================================
    console.log('\n=== PHASE 17 — MONTHLY REPORTS ===');
    // =======================================================================
    const client = await prisma.client.create({ data: { name: `${T} Report Client`, clientCode: 'ZZRC1' } });
    const client2 = await prisma.client.create({ data: { name: `${T} Second Client`, clientCode: 'ZZRC2' } });
    const project = await prisma.project.create({ data: { name: `${T} Campaign`, projectCode: 'ZZRP1', clientId: client.id, departmentId: dept.id, status: 'in_progress', members: { create: [{ userId: kavya.id }, { userId: arun.id }] } } });
    const project2 = await prisma.project.create({ data: { name: `${T} Side project`, projectCode: 'ZZRP2', clientId: client2.id, status: 'completed' } });

    const rt = (title, extra) => prisma.task.create({ data: { title: `${T} ${title}`, clientId: client.id, projectId: project.id, taskCode: `ZZRT${Math.floor(Math.random() * 1e6)}`, ...extra } });
    // In March 2025 (all past, so every open one is overdue).
    await rt('M completed 1', { assigneeId: kavya.id, status: 'completed', dueDate: D('2025-03-05'), completedAt: ist('2025-03-05', '12:00'), priority: 'high' });
    await rt('M completed 2', { assigneeId: kavya.id, status: 'completed', dueDate: D('2025-03-20'), completedAt: ist('2025-03-21', '09:00') });
    await rt('M in progress', { assigneeId: kavya.id, status: 'in_progress', dueDate: D('2025-03-10') });
    await rt('M to do', { assigneeId: kavya.id, status: 'to_do', dueDate: D('2025-03-31') });
    await rt('M cancelled', { assigneeId: kavya.id, status: 'cancelled', dueDate: D('2025-03-15') });
    await rt('M no due date', { assigneeId: kavya.id, status: 'waiting', createdAt: ist('2025-03-02', '10:00') });
    await prisma.task.create({ data: { title: `${T} M other client`, taskCode: 'ZZRTX1', clientId: client2.id, projectId: project2.id, assigneeId: kavya.id, status: 'completed', dueDate: D('2025-03-12'), completedAt: ist('2025-03-12', '10:00') } });
    await rt('M arun', { assigneeId: arun.id, status: 'pending_approval', dueDate: D('2025-03-18') });
    await rt('M unassigned', { departmentId: dept.id, status: 'to_do', dueDate: D('2025-03-25') });
    await rt('M outsider in dept task', { departmentId: dept.id, assigneeId: outsider.id, status: 'completed', dueDate: D('2025-03-08'), completedAt: ist('2025-03-08', '10:00') });
    // Boundaries: not March.
    await rt('Feb 28', { assigneeId: kavya.id, status: 'completed', dueDate: D('2025-02-28'), completedAt: ist('2025-03-01', '00:30') });
    await rt('Apr 1', { assigneeId: kavya.id, status: 'to_do', dueDate: D('2025-04-01') });
    await rt('no due, created Apr 1 00:10 IST', { assigneeId: kavya.id, status: 'to_do', createdAt: ist('2025-04-01', '00:10') });

    // Content, revisions, communications, attendance in March.
    const c1 = await prisma.content.create({ data: { sheetRowId: SHEET_SENTINEL + 2, clientId: client.id, contentTopic: `${T} Holi post`, contentDate: D('2025-03-12'), platform: 'Instagram', status: 'published', approvalStatus: 'approved', publishedDate: D('2025-03-13'), designerId: kavya.id, assignedToId: arun.id, revisionCount: 1 } });
    await prisma.content.create({ data: { sheetRowId: SHEET_SENTINEL + 3, clientId: client.id, contentTopic: `${T} Womens day`, contentDate: D('2025-03-08'), status: 'approved', approvalStatus: 'approved', designerId: kavya.id } });
    await prisma.content.create({ data: { sheetRowId: SHEET_SENTINEL + 4, clientId: client.id, contentTopic: `${T} Awaiting`, contentDate: D('2025-03-28'), status: 'final_review', approvalStatus: 'pending', assignedToId: kavya.id } });
    await prisma.content.create({ data: { sheetRowId: SHEET_SENTINEL + 5, clientId: client.id, contentTopic: `${T} April post`, contentDate: D('2025-04-02'), status: 'planning', designerId: kavya.id } });
    await prisma.revision.create({ data: { contentId: c1.id, revisionNumber: 1, kind: 'final', feedback: 'Brighter colours', assignedToId: kavya.id, submittedById: arun.id, status: 'completed', createdAt: ist('2025-03-12', '15:00') } });
    await prisma.communication.createMany({
      data: [
        { clientId: client.id, projectId: project.id, commType: 'whatsapp', commDate: D('2025-03-03'), commTime: new Date('1970-01-01T11:00:00Z'), message: 'Kickoff', addedById: boss.id },
        { clientId: client.id, commType: 'meeting', commDate: D('2025-03-19'), message: 'Review meeting', addedById: arun.id },
        { clientId: client.id, commType: 'phone', commDate: D('2025-04-01'), message: 'April call' },
      ],
    });
    await prisma.attendance.createMany({
      data: [
        { userId: kavya.id, workDate: D('2025-03-03'), loginAt: ist('2025-03-03', '09:00'), logoutAt: ist('2025-03-03', '17:30'), durationMinutes: 510, sessionStatus: 'closed' },
        { userId: kavya.id, workDate: D('2025-03-04'), loginAt: ist('2025-03-04', '10:00'), logoutAt: ist('2025-03-04', '13:00'), durationMinutes: 180, sessionStatus: 'auto_closed' },
      ],
    });

    console.log('\n[17.1] Employee report');
    const er = await call('GET', `/reports/employee?month=${MONTH}&employeeId=${kavya.id}`, { token: A });
    const e = er.data;
    check(er.status === 200 && e.period.label === 'March 2025' && e.subject.employeeCode === 'ZZR001', 'report for Kavya, March 2025');
    const et = e.summary.tasks;
    check(et.total === 7 && et.completed === 3 && et.cancelled === 1 && et.inProgress === 1 && et.pending === 2 && et.overdue === 2,
      'tasks: 7 total (6 due in March + 1 undated created in March), 3 completed, 1 cancelled, 1 in progress, 2 pending, 2 overdue (the undated one cannot be overdue)', et);
    check(et.completionRate === 50, 'completion rate = 3 / (7 − 1 cancelled) = 50%', et.completionRate);
    check(et.completedInMonth === 4, 'completed during March = 4 (includes the Feb-28 task finished on 1 March IST)', et.completedInMonth);
    check(!e.tasks.some((t) => /Feb 28|Apr 1|created Apr/.test(t.title)), 'month boundaries respected (28 Feb, 1 Apr, 00:10 IST on 1 Apr excluded)');
    check(e.summary.attendance.workingDays === 2 && e.summary.attendance.workingMinutes === 690 && e.summary.attendance.missedLogouts === 1, 'attendance: 2 working days, 690 min, 1 missed logout', e.summary.attendance);
    check(e.attendance.length === 2 && e.attendance[0].date === '2025-03-03', 'login/logout per working day');
    check(e.clients.length === 2 && e.clients.find((c) => c.name === `${T} Report Client`).tasks === 6 && e.clients.find((c) => c.name === `${T} Report Client`).content === 3, 'clients worked on: 2 (6 tasks + 3 content for the main client)', e.clients);
    check(e.projects.some((p) => p.projectCode === 'ZZRP1' && p.tasksInMonth === 6 && p.member) && e.projects.some((p) => p.projectCode === 'ZZRP2'), 'projects: from tasks and membership');
    check(e.content.length === 3 && !e.content.some((c) => c.topic.includes('April')) && e.content.find((c) => c.topic.includes('Holi')).role === 'Production', 'content: 3 in March, with her role');
    check(e.revisions.length === 1 && e.revisions[0].feedback === 'Brighter colours', 'revisions assigned in March');

    const filtered = (await call('GET', `/reports/employee?month=${MONTH}&employeeId=${kavya.id}&status=completed`, { token: A })).data;
    check(filtered.summary.tasks.total === 3 && filtered.tasks.every((t) => t.status === 'completed'), 'status filter');
    const byProject = (await call('GET', `/reports/employee?month=${MONTH}&employeeId=${kavya.id}&projectId=${project2.id}`, { token: A })).data;
    check(byProject.summary.tasks.total === 1, 'project filter');
    const byClient = (await call('GET', `/reports/employee?year=2025&month=3&employeeId=${kavya.id}&clientId=${client.id}`, { token: A })).data;
    check(byClient.summary.tasks.total === 6 && byClient.period.month === '2025-03', 'client filter, and year + month form (year=2025&month=3)');

    console.log('\n[17.2] Client report');
    const cr = (await call('GET', `/reports/client?month=${MONTH}&clientId=${client.id}`, { token: A })).data;
    check(cr.summary.projects.total === 1 && cr.summary.projects.active === 1, 'projects');
    check(cr.summary.tasks.total === 9 && cr.summary.tasks.completed === 3, 'tasks: 9 for the client in March (Kavya 6, Arun 1, unassigned 1, outsider 1)', cr.summary.tasks);
    check(cr.summary.content.total === 3 && cr.summary.content.approved === 2 && cr.summary.content.published === 1 && cr.summary.content.awaitingApproval === 1, 'content: 3, approved 2, published 1, awaiting 1', cr.summary.content);
    check(cr.summary.revisions === 1, 'revisions: 1');
    const teamNames = cr.team.map((t) => t.name).sort();
    check(JSON.stringify(teamNames) === JSON.stringify([`${T} arun`, `${T} kavya`, `${T} outsider`]), 'team involved: Arun, Kavya, outsider', teamNames);
    check(cr.team.find((t) => t.name === `${T} arun`).roles.includes('SMM owner'), 'team roles recorded');
    check(cr.summary.communications.total === 2 && cr.summary.communications.byType.whatsapp === 1 && cr.summary.communications.byType.meeting === 1, 'communication: 2 in March by type (April call excluded)');

    console.log('\n[17.3] Department report');
    const dr = (await call('GET', `/reports/department?month=${MONTH}&departmentId=${dept.id}`, { token: A })).data;
    // Dept tasks: Kavya's 7 (assignee in dept) + Arun 1 + unassigned dept-tagged 1 + outsider on a dept-tagged task 1 = 10
    check(dr.summary.tasks.total === 10, 'tasks: department-tagged tasks + tasks of department members without their own department (10)', dr.summary.tasks);
    check(dr.summary.tasks.completed === 4 && dr.summary.tasks.completionRate === Math.round((4 / 9) * 1000) / 10, 'completed 4, rate 4/9', dr.summary.tasks);
    check(dr.summary.unassignedTasks === 1 && dr.summary.employees === 2, '1 unassigned task, 2 active employees');
    const ow = dr.employeeWorkload.find((x) => x.name === `${T} outsider`);
    check(ow && ow.inDepartment === false && ow.total === 1, 'employee workload includes someone from another department working on a department task');
    check(dr.employeeWorkload.find((x) => x.name === `${T} kavya`).total === 7, 'employee workload: Kavya 7');
    check(dr.clientWorkload.length === 2 && dr.clientWorkload[0].total === 9, 'client workload: 9 for the main client, 1 for the second', dr.clientWorkload.map((c) => [c.name, c.total]));
    const outsiderDept = (await call('GET', `/reports/department?month=${MONTH}&departmentId=${otherDept.id}`, { token: A })).data;
    check(outsiderDept.summary.tasks.total === 0, "a task tagged to Studio does not count for the assignee's own department");

    console.log('\n[17.4] Empty month');
    const empties = [
      ['employee', `employeeId=${kavya.id}`],
      ['client', `clientId=${client.id}`],
      ['department', `departmentId=${dept.id}`],
    ];
    for (const [type, qs] of empties) {
      const r = await call('GET', `/reports/${type}?month=${EMPTY_MONTH}&${qs}`, { token: A });
      check(r.status === 200 && r.data.summary.tasks.total === 0 && r.data.summary.tasks.completionRate === null && r.data.tasks.length === 0,
        `${type} report for an empty month: zeros, completion rate null (not NaN), no rows`);
    }
    const ee = (await call('GET', `/reports/employee?month=${EMPTY_MONTH}&employeeId=${kavya.id}`, { token: A })).data;
    check(ee.summary.attendance.workingDays === 0 && ee.attendance.length === 0 && ee.content.length === 0 && ee.revisions.length === 0, 'empty month: no attendance, content or revisions');

    console.log('\n[17.5] Validation and access');
    for (const [label, qs] of [['bad month', 'month=2025-13'], ['missing employee', 'month=2025-03'], ['year with bad month', 'year=2025&month=14'], ['bad status', 'status=done']]) {
      const r = await call('GET', `/reports/employee?${qs}${label === 'missing employee' ? '' : `&employeeId=${kavya.id}`}${qs.includes('month') ? '' : '&month=2025-03'}`, { token: A });
      check(r.status === 400, `${label} -> 400`, r.body);
    }
    check((await call('GET', `/reports/client?month=${MONTH}&clientId=999999`, { token: A })).status === 404, 'unknown client -> 404');
    check((await call('GET', `/reports/employee?month=${MONTH}&employeeId=${kavya.id}`, { token: K })).status === 403, 'employee cannot view reports (403)');

    // =======================================================================
    console.log('\n=== PHASE 18 — REPORT EXPORT ===');
    // =======================================================================
    const exp = (type, format, qs, token = A) => call('GET', `/reports/${type}/export?format=${format}&${qs}`, { token, raw: true });
    const idLeaks = (text, ids) => ids.filter((x) => text.includes(String(x)));

    console.log('\n[18.1] Employee report export');
    let r = await exp('employee', 'csv', `month=${MONTH}&employeeId=${kavya.id}&status=completed`);
    let csv = r.buffer.toString('utf8');
    check(r.status === 200 && r.headers.get('content-type').startsWith('text/csv') && /attachment; filename="sage-employee-report-zzr-kavya-zzr001-2025-03\.csv"/.test(r.headers.get('content-disposition')), 'CSV download with a descriptive file name', r.headers.get('content-disposition'));
    check(csv.startsWith('﻿SAGE CRM — Sage GFX') && csv.includes('Employee Monthly Report') && csv.includes('Month,March 2025') && csv.includes('Employee,ZZR kavya (ZZR001)'), 'CSV: branding, title, month, employee');
    check(csv.includes('Filter: Status,completed') && /Generated,"?\d{1,2} \w{3,4} \d{4}/.test(csv), 'CSV: filter and generated date');
    check(csv.includes('Total tasks,3') && csv.includes('Completion rate,100%') && csv.includes('Working duration,11h 30m'), 'CSV: summary values');
    check(csv.includes('Tasks (3)') && csv.includes('Attendance (login / logout) (2)') && csv.includes('Revisions (1)'), 'CSV: detailed sections with counts');
    const headerLines = csv.split('\r\n').filter((l) => /^(Code|Date|#|Employee|Client)(,|$)/.test(l));
    check(headerLines.length > 0 && headerLines.every((l) => !/(^|,)"?(id|ID|Id)"?(,|$)/.test(l)), 'no ID columns');
    check(idLeaks(csv, [SHEET_SENTINEL + 2, SHEET_SENTINEL + 3]).length === 0, 'no content sheet ids in the file');

    r = await exp('employee', 'xlsx', `month=${MONTH}&employeeId=${kavya.id}`);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(r.buffer);
    const sheetNames = wb.worksheets.map((w) => w.name);
    check(r.status === 200 && JSON.stringify(sheetNames) === JSON.stringify(['Summary', 'Tasks', 'Attendance (login - logout)', 'Clients worked on', 'Projects', 'Content', 'Revisions']), 'Excel: summary + one sheet per section', sheetNames);
    const summaryVals = wb.getWorksheet('Summary').getSheetValues().flat().map(String);
    check(summaryVals.includes('SAGE CRM') && summaryVals.includes('March 2025') && summaryVals.includes('ZZR kavya (ZZR001)') && summaryVals.includes('Generated'), 'Excel: branding, month, employee, generated');
    const taskSheet = wb.getWorksheet('Tasks');
    const taskHeaderRow = taskSheet.getRows(1, taskSheet.rowCount).find((row) => row.getCell(1).value === 'Code');
    check(taskHeaderRow && taskSheet.rowCount - taskHeaderRow.number === 7, 'Excel: 7 task rows under the header', taskSheet.rowCount);

    r = await exp('employee', 'pdf', `month=${MONTH}&employeeId=${kavya.id}`);
    let text = pdfText(r.buffer);
    check(r.status === 200 && r.buffer.slice(0, 5).toString() === '%PDF-' && r.headers.get('content-type') === 'application/pdf', 'PDF download');
    check(text.includes('SAGE CRM') && text.includes('Sage GFX') && text.includes('Employee Monthly Report') && text.includes('March 2025') && text.includes('ZZR kavya (ZZR001)'), 'PDF: branding, title, month, employee');
    check(text.includes('Summary') && text.includes('Completion rate') && text.includes('50%') && text.includes('M completed 1') && /Generated \d/.test(text), 'PDF: summary, detail rows and generated date');
    check(idLeaks(text, [SHEET_SENTINEL + 2]).length === 0, 'PDF: no content sheet id');

    console.log('\n[18.2] Client report export');
    r = await exp('client', 'csv', `month=${MONTH}&clientId=${client.id}`);
    csv = r.buffer.toString('utf8');
    check(csv.includes('Client Monthly Report') && csv.includes('Client,ZZR Report Client (ZZRC1)') && csv.includes('Approved content,2') && csv.includes('Published content,1'), 'client CSV: subject and content summary');
    check(csv.includes('Team involved (3)') && csv.includes('Communication (2)') && csv.includes('Kickoff'), 'client CSV: team and communication sections');
    r = await exp('client', 'pdf', `month=${MONTH}&clientId=${client.id}`);
    text = pdfText(r.buffer);
    check(text.includes('Client Monthly Report') && text.includes('Holi post') && text.includes('Review meeting'), 'client PDF: content and communication rows');

    console.log('\n[18.3] Department report export');
    r = await exp('department', 'xlsx', `month=${MONTH}&departmentId=${dept.id}`);
    const dwb = new ExcelJS.Workbook();
    await dwb.xlsx.load(r.buffer);
    check(dwb.worksheets.map((w) => w.name).join('|') === 'Summary|Employee workload|Client workload|Tasks', 'department Excel sheets');
    const empVals = dwb.getWorksheet('Employee workload').getSheetValues().flat().map(String);
    check(empVals.some((v) => v.includes('ZZR outsider (ZZR003) — other department')), 'department Excel: cross-department worker flagged');
    r = await exp('department', 'pdf', `month=${MONTH}&departmentId=${dept.id}`);
    check(pdfText(r.buffer).includes('Department Monthly Report') && pdfText(r.buffer).includes('ZZR Studio'), 'department PDF');

    console.log('\n[18.4] Empty report');
    for (const [type, qs] of empties) {
      const pdf = await exp(type, 'pdf', `month=${EMPTY_MONTH}&${qs}`);
      const c = await exp(type, 'csv', `month=${EMPTY_MONTH}&${qs}`);
      const x = await exp(type, 'xlsx', `month=${EMPTY_MONTH}&${qs}`);
      const ct = c.buffer.toString('utf8');
      check(pdf.status === 200 && pdfText(pdf.buffer).includes('No records for this month.') && pdfText(pdf.buffer).includes('January 2024'), `${type}: empty PDF says "No records for this month."`);
      check(ct.includes('Total tasks,0') && ct.includes('Completion rate,n/a') && ct.includes('No records for this month.'), `${type}: empty CSV shows zeros and n/a`);
      check(x.status === 200 && x.buffer.length > 1000, `${type}: empty Excel generated`);
    }
    check((await exp('employee', 'docx', `month=${MONTH}&employeeId=${kavya.id}`)).status === 400, 'unsupported format -> 400');
    check((await exp('employee', 'pdf', `month=${MONTH}&employeeId=${kavya.id}`, K)).status === 403, 'employee cannot export (403)');
    check((await prisma.activityLog.count({ where: { action: 'REPORT_EXPORTED', userId: boss.id } })) >= 10, 'every export is recorded in the activity log');

    // =======================================================================
    console.log('\n[18.5] Large dataset (3,000 tasks, 1 month)');
    // =======================================================================
    const statuses = ['to_do', 'in_progress', 'waiting', 'pending_approval', 'revision_required', 'completed', 'cancelled'];
    const bulk = [];
    for (let i = 0; i < 3000; i += 1) {
      const status = statuses[i % statuses.length];
      bulk.push({
        title: `${T} bulk ${String(i).padStart(4, '0')} ${'lorem ipsum '.repeat(i % 5)}`,
        taskCode: `ZZRL${String(i).padStart(5, '0')}`,
        clientId: client2.id,
        departmentId: dept.id,
        assigneeId: i % 2 ? kavya.id : arun.id,
        status,
        priority: ['low', 'medium', 'high', 'urgent'][i % 4],
        dueDate: D(`2025-04-${String((i % 30) + 1).padStart(2, '0')}`),
        completedAt: status === 'completed' ? ist(`2025-04-${String((i % 30) + 1).padStart(2, '0')}`, '12:00') : null,
      });
    }
    for (let i = 0; i < bulk.length; i += 500) await prisma.task.createMany({ data: bulk.slice(i, i + 500) });
    const perStatus = Math.floor(3000 / 7); // 428 each, 4 remainder go to the first four statuses

    let t0 = Date.now();
    const big = (await call('GET', `/reports/department?month=${LARGE_MONTH}&departmentId=${dept.id}`, { token: A })).data;
    const jsonMs = Date.now() - t0;
    // + the 3 Studio-member tasks due in April from the March fixtures? No: only "Apr 1" (Kavya) and the undated one created 1 Apr (Kavya).
    check(big.summary.tasks.total === 3002, 'large department report counts every task (3,000 + 2 fixtures)', big.summary.tasks.total);
    check(big.summary.tasks.completed === perStatus && big.summary.tasks.cancelled === perStatus, `status counts exact (${perStatus} completed, ${perStatus} cancelled)`, big.summary.tasks);
    check(big.tasks.length === 3002 && big.employeeWorkload.find((x) => x.name === `${T} kavya`).total === 1502, 'all rows returned; workload split exact');
    check(jsonMs < 8000, `report built in ${jsonMs} ms`);

    t0 = Date.now();
    const bigPdf = await exp('department', 'pdf', `month=${LARGE_MONTH}&departmentId=${dept.id}`);
    const pdfMs = Date.now() - t0;
    const pages = pdfPages(bigPdf.buffer);
    check(bigPdf.status === 200 && pages > 60, `large PDF paginates: ${pages} pages, ${Math.round(bigPdf.buffer.length / 1024)} KB, ${pdfMs} ms`);
    const bigText = pdfText(bigPdf.buffer);
    check(bigText.includes('ZZRL00000') && bigText.includes('ZZRL02999') && bigText.includes(`Page ${pages} of ${pages}`), 'first and last task present; footer numbers every page',
      { first: bigText.includes('ZZRL00000'), last: bigText.includes('ZZRL02999'), footer: bigText.includes(`Page ${pages} of ${pages}`), pages, footerSample: bigText.slice(bigText.lastIndexOf('Page '), bigText.lastIndexOf('Page ') + 20) });
    check(pdfMs < 30000, 'large PDF generated in reasonable time');

    const bigCsv = await exp('department', 'csv', `month=${LARGE_MONTH}&departmentId=${dept.id}`);
    const bigCsvText = bigCsv.buffer.toString('utf8');
    check(bigCsvText.includes('Tasks (3002)') && (bigCsvText.match(/ZZRL\d{5}/g) || []).length === 3000, 'large CSV has all 3,000 task rows');
    const bigXlsx = await exp('department', 'xlsx', `month=${LARGE_MONTH}&departmentId=${dept.id}`);
    const bwb = new ExcelJS.Workbook();
    await bwb.xlsx.load(bigXlsx.buffer);
    const bt = bwb.getWorksheet('Tasks');
    check(bt.rowCount >= 3002 + 1, `large Excel: ${bt.rowCount} rows on the Tasks sheet`);
  } catch (err) {
    failed++;
    console.error('UNEXPECTED:', err);
  } finally {
    await cleanup().catch((err) => console.error('cleanup failed', err));
    await backend.stop();
    await prisma.$disconnect();
  }

  console.log(`\n================  ${passed} passed, ${failed} failed  ================\n`);
  if (failed) process.exitCode = 1;
})();
