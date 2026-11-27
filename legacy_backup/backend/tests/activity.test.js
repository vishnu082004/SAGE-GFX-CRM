/**
 * Phase 15 — activity logs: important operations create audit records, the
 * table is append-only, and only admins can read and filter it.
 *
 *   npm run test:activity
 *
 * Own backend on :5071 + Apps Script emulator (for content feedback/revision/approval).
 */
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');
const { purgeActivityLogs } = require('./support/purgeActivity');
const { createEmulator } = require('./support/appsScriptEmulator');
const { startBackend } = require('./support/backendProcess');

const prisma = new PrismaClient();
const SECRET = 'activity-emulator-secret-0123456789abcdef';
const P = 'zzl_';
const T = 'ZZL';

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
  let json = null;
  try { json = await res.json(); } catch { /* empty */ }
  return { status: res.status, body: json, data: json?.data };
}

const TODAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
const day = (n) => new Date(Date.parse(`${TODAY}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const safeFinal = (min) => { let n = min; while (new Date(`${day(n - 2)}T00:00:00Z`).getUTCDay() === 0) n += 1; return day(n); };

let startedAt;

async function cleanup() {
  const users = await prisma.user.findMany({ where: { username: { startsWith: P } }, select: { id: true } });
  const ids = users.map((u) => u.id);
  const clients = await prisma.client.findMany({ where: { name: { startsWith: T } }, select: { id: true } });
  const clientIds = clients.map((c) => c.id);
  const contents = await prisma.content.findMany({ where: { OR: [{ contentTopic: { startsWith: T } }, { clientId: { in: clientIds } }] }, select: { id: true } });
  const tasks = await prisma.task.findMany({ where: { OR: [{ clientId: { in: clientIds } }, { title: { contains: T } }, { assigneeId: { in: ids } }] }, select: { id: true } });
  const taskIds = tasks.map((t) => t.id);
  await prisma.task.updateMany({ where: { parentTaskId: { in: taskIds } }, data: { parentTaskId: null } });
  await prisma.task.deleteMany({ where: { id: { in: taskIds } } });
  await prisma.content.deleteMany({ where: { id: { in: contents.map((c) => c.id) } } });
  await prisma.communication.deleteMany({ where: { clientId: { in: clientIds } } });
  await prisma.project.deleteMany({ where: { clientId: { in: clientIds } } });
  await prisma.client.deleteMany({ where: { id: { in: clientIds } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
  await prisma.department.deleteMany({ where: { name: { startsWith: T } } });
  await purgeActivityLogs(prisma, { where: { OR: [{ description: { contains: T } }, { description: { contains: P } }] } });
}

async function makeUser(username, { dept = null, role = 'employee' } = {}) {
  const r = await prisma.role.findUniqueOrThrow({ where: { name: role } });
  const d = dept ? await prisma.department.findUniqueOrThrow({ where: { name: dept } }) : null;
  return prisma.user.create({
    data: { name: `${T} ${username}`, username: P + username, email: `${P}${username}@sage.local`, passwordHash: await bcrypt.hash('Log@12345', 12), roleId: r.id, departmentId: d?.id ?? null },
  });
}

(async () => {
  await cleanup();
  const emu = createEmulator({ secret: SECRET });
  const url = await emu.start();
  const backend = await startBackend({ port: 5071, env: { GOOGLE_APPS_SCRIPT_URL: url, GOOGLE_APPS_SCRIPT_SECRET: SECRET, CONTENT_SHEET_CACHE_MS: '0', CONTENT_SHEET_REFRESH_MS: '0', WEEKLY_OFF_DAYS: '0' } });
  BASE = backend.base;
  startedAt = new Date(Date.now() - 1000);

  try {
    const login = async (u, pw = 'Log@12345') => (await call('POST', '/auth/login', { body: { identifier: P + u, password: pw } })).data?.token;
    const boss = await makeUser('boss', { role: 'admin' });
    const smm = await makeUser('smm', { dept: 'SMM' });
    const designer = await makeUser('designer', { dept: 'Graphic Design' });
    const worker = await makeUser('worker');
    const helper = await makeUser('helper');

    const A = await login('boss');
    const S = await login('smm');

    /** The newest entries matching action (+ optional entity), created during this run. */
    const logsOf = (action, where = {}) => prisma.activityLog.findMany({
      where: { action, createdAt: { gte: startedAt }, ...where },
      orderBy: { id: 'desc' },
    });
    /** Checks one entry has every tracked field. */
    const complete = (e, { userId, entityType, entityId, text }) =>
      e && e.userId === userId && e.entityType === entityType && (entityId === undefined || e.entityId === entityId)
      && typeof e.description === 'string' && (!text || text.test(e.description))
      && e.createdAt instanceof Date && Math.abs(Date.now() - e.createdAt.getTime()) < 5 * 60000
      && typeof e.ipAddress === 'string' && e.ipAddress.length > 0;

    // =======================================================================
    console.log('\n[1] Attendance events');
    // =======================================================================
    let e = (await logsOf('ATTENDANCE_LOGIN', { userId: boss.id }))[0];
    check(complete(e, { userId: boss.id, entityType: 'attendance', text: /ZZL boss logged in/ }), 'login -> ATTENDANCE_LOGIN with user, entity, description, timestamp, IP', e);
    check(e?.ipAddress === '127.0.0.1', `IP address captured from the request (${e?.ipAddress})`);
    const W = await login('worker');
    await call('POST', '/auth/logout', { token: W });
    e = (await logsOf('ATTENDANCE_LOGOUT', { userId: worker.id }))[0];
    check(complete(e, { userId: worker.id, entityType: 'attendance', text: /logged out after \d+ min/ }), 'logout -> ATTENDANCE_LOGOUT with duration');
    await call('POST', '/auth/login', { body: { identifier: P + 'worker', password: 'wrong-one' } });
    e = (await logsOf('LOGIN_FAILED', { userId: worker.id }))[0];
    check(complete(e, { userId: worker.id, entityType: 'user', entityId: worker.id, text: /wrong password/ }) && !/wrong-one/.test(e.description), 'failed login -> LOGIN_FAILED (password never logged)');
    const beforeUnknown = await prisma.activityLog.count({ where: { action: 'LOGIN_FAILED', createdAt: { gte: startedAt } } });
    await call('POST', '/auth/login', { body: { identifier: 'zzl_nobody_here', password: 'x' } });
    check((await prisma.activityLog.count({ where: { action: 'LOGIN_FAILED', createdAt: { gte: startedAt } } })) === beforeUnknown, 'unknown usernames are not logged');

    const stale = await prisma.attendance.create({ data: { userId: helper.id, loginAt: new Date(Date.now() - 30 * 3600000), workDate: new Date(`${day(-1)}T00:00:00Z`), sessionStatus: 'open' } });
    await call('GET', '/attendance/daily', { token: A }); // runs the stale-session sweep
    e = (await logsOf('ATTENDANCE_AUTO_CLOSED', { entityId: stale.id }))[0];
    check(e && e.userId === null && /ZZL helper's session was auto-closed/.test(e.description), 'missed logout auto-close -> ATTENDANCE_AUTO_CLOSED by the system (user null)', e);
    await call('PATCH', `/attendance/sessions/${stale.id}`, { token: A, body: { logoutAt: new Date(Date.now() - 24 * 3600000).toISOString(), notes: 'Confirmed by phone' } });
    e = (await logsOf('ATTENDANCE_CORRECTED', { entityId: stale.id }))[0];
    check(complete(e, { userId: boss.id, entityType: 'attendance', entityId: stale.id, text: /Corrected ZZL helper's logout.*Confirmed by phone/ }), 'admin correction -> ATTENDANCE_CORRECTED');

    // =======================================================================
    console.log('\n[2] Employee changes');
    // =======================================================================
    const deptRes = await call('POST', '/departments', { token: A, body: { name: `${T} Motion`, description: 'Test dept' } });
    e = (await logsOf('DEPARTMENT_CREATED', { entityId: deptRes.data.department.id }))[0];
    check(complete(e, { userId: boss.id, entityType: 'department', text: /ZZL Motion/ }), 'department created -> DEPARTMENT_CREATED');
    await call('PUT', `/departments/${deptRes.data.department.id}`, { token: A, body: { name: `${T} Motion Studio` } });
    check((await logsOf('DEPARTMENT_UPDATED', { entityId: deptRes.data.department.id }))[0]?.description.includes('ZZL Motion → ZZL Motion Studio'), 'department renamed -> DEPARTMENT_UPDATED with old → new');

    const roles = (await call('GET', '/users/roles', { token: A })).data.roles;
    const newEmp = await call('POST', '/users', { token: A, body: { name: `${T} Newbie`, username: `${P}newbie`, email: `${P}newbie@sage.local`, password: 'Newbie@1234', roleId: roles.find((r) => r.name === 'employee').id } });
    const newId = newEmp.data.user.id;
    e = (await logsOf('EMPLOYEE_CREATED', { entityId: newId }))[0];
    check(complete(e, { userId: boss.id, entityType: 'user', entityId: newId, text: /Created employee ZZL Newbie/ }) && !/Newbie@1234/.test(e.description), 'employee created -> EMPLOYEE_CREATED (password not logged)');

    await call('PUT', `/users/${newId}`, { token: A, body: { departmentId: deptRes.data.department.id, roleId: roles.find((r) => r.name === 'admin').id, designation: 'Animator', password: 'Changed@9876' } });
    const empActions = (await prisma.activityLog.findMany({ where: { entityType: 'user', entityId: newId, createdAt: { gte: startedAt } } })).map((x) => x.action);
    for (const a of ['EMPLOYEE_DEPARTMENT_CHANGED', 'EMPLOYEE_ROLE_CHANGED', 'EMPLOYEE_PASSWORD_CHANGED', 'EMPLOYEE_UPDATED']) {
      check(empActions.includes(a), `one edit changing department, role, password and designation -> ${a}`, empActions);
    }
    check((await logsOf('EMPLOYEE_ROLE_CHANGED', { entityId: newId }))[0]?.description.includes('employee → admin'), 'role change records old → new');
    check(!(await prisma.activityLog.findMany({ where: { entityId: newId, entityType: 'user' } })).some((x) => /Changed@9876/.test(x.description || '')), 'the new password never appears in the log');
    await call('PATCH', `/users/${newId}/status`, { token: A, body: { status: 'inactive' } });
    check((await logsOf('EMPLOYEE_DEACTIVATED', { entityId: newId })).length === 1, 'deactivation -> EMPLOYEE_DEACTIVATED');
    await call('PATCH', `/users/${newId}/status`, { token: A, body: { status: 'active' } });
    check((await logsOf('EMPLOYEE_ACTIVATED', { entityId: newId })).length === 1, 'activation -> EMPLOYEE_ACTIVATED');

    // =======================================================================
    console.log('\n[3] Clients and projects');
    // =======================================================================
    const client = (await call('POST', '/clients', { token: A, body: { name: `${T} Organics` } })).data.client;
    e = (await logsOf('CREATE_CLIENT', { entityId: client.id }))[0];
    check(complete(e, { userId: boss.id, entityType: 'client', entityId: client.id, text: /ZZL Organics/ }), 'client created -> CREATE_CLIENT');
    await call('PUT', `/clients/${client.id}`, { token: A, body: { contactPerson: 'Meena' } });
    check((await logsOf('UPDATE_CLIENT', { entityId: client.id })).length === 1, 'client updated -> UPDATE_CLIENT');
    await call('PATCH', `/clients/${client.id}/status`, { token: A, body: { status: 'on_hold' } });
    check((await logsOf('CLIENT_STATUS_CHANGE', { entityId: client.id }))[0]?.description.includes('active to on_hold'), 'client status change -> CLIENT_STATUS_CHANGE with old → new');

    const project = (await call('POST', '/projects', { token: A, body: { name: `${T} Launch`, clientId: client.id } })).data.project;
    check(complete((await logsOf('CREATE_PROJECT', { entityId: project.id }))[0], { userId: boss.id, entityType: 'project', entityId: project.id }), 'project created -> CREATE_PROJECT');
    await call('PUT', `/projects/${project.id}`, { token: A, body: { status: 'in_progress' } });
    check((await logsOf('PROJECT_STATUS_CHANGE', { entityId: project.id })).length === 1, 'project status change -> PROJECT_STATUS_CHANGE');

    // =======================================================================
    console.log('\n[4] Tasks: creation, assignment, reassignment, status');
    // =======================================================================
    const task = (await call('POST', '/tasks', { token: A, body: { title: `${T} Brochure`, projectId: project.id } })).data.task;
    check(complete((await logsOf('CREATE_TASK', { entityId: task.id }))[0], { userId: boss.id, entityType: 'task', entityId: task.id }), 'task created -> CREATE_TASK');
    await call('PATCH', `/tasks/${task.id}/assign`, { token: A, body: { assigneeId: worker.id } });
    check((await logsOf('TASK_ASSIGNED', { entityId: task.id }))[0]?.description.includes('assigned to ZZL worker'), 'first assignment -> TASK_ASSIGNED');
    await call('PATCH', `/tasks/${task.id}/assign`, { token: A, body: { assigneeId: helper.id } });
    check((await logsOf('TASK_REASSIGNED', { entityId: task.id }))[0]?.description.includes('from ZZL worker to ZZL helper'), 'reassignment -> TASK_REASSIGNED with from/to');
    // A general edit that changes several things at once still yields the specific actions.
    await call('PUT', `/tasks/${task.id}`, { token: A, body: { assigneeId: worker.id, status: 'in_progress', priority: 'urgent', dueDate: day(4), notes: 'Rush' } });
    const kinds = (await prisma.activityLog.findMany({ where: { entityType: 'task', entityId: task.id, createdAt: { gte: startedAt } }, orderBy: { id: 'asc' } })).map((x) => x.action);
    for (const a of ['TASK_REASSIGNED', 'TASK_STATUS_CHANGE', 'TASK_PRIORITY_CHANGE', 'TASK_DEADLINE_CHANGE', 'UPDATE_TASK']) {
      check(kinds.includes(a), `a combined edit logs ${a}`, kinds);
    }
    const WK = await login('worker');
    await call('PATCH', `/tasks/${task.id}/status`, { token: WK, body: { status: 'completed' } });
    e = (await logsOf('TASK_STATUS_CHANGE', { entityId: task.id, userId: worker.id }))[0];
    check(e && /in_progress → completed/.test(e.description), 'employee status change is attributed to the employee');

    // =======================================================================
    console.log('\n[5] Content changes, feedback, revision, approval, production');
    // =======================================================================
    const act = (id, a, body = {}, token = S) => call('POST', `/content/${id}/actions/${a}`, { token, body });
    const item = (await call('POST', '/content', { token: S, body: { contentDate: day(1), clientId: client.id, platform: 'Instagram', topic: `${T} Summer reel`, contentType: 'Reel', finalDeadline: safeFinal(10) } })).data.item;
    const mirror = await prisma.content.findUnique({ where: { sheetRowId: item.id } });
    check(complete((await logsOf('CREATE_CONTENT', { entityId: mirror.id }))[0], { userId: smm.id, entityType: 'content', entityId: mirror.id }), 'content created -> CREATE_CONTENT (entity = internal content row, not the sheet id)');
    await call('PUT', `/content/${item.id}`, { token: S, body: { caption: 'Beat the heat' } });
    check((await logsOf('UPDATE_CONTENT', { entityId: mirror.id }))[0]?.description.includes('caption'), 'content edited -> UPDATE_CONTENT listing fields');
    emu.sheet().rows.find((r) => r[0] === item.id)[6] = 'Changed straight in the sheet';
    await call('GET', `/content/${item.id}`, { token: S });
    e = (await logsOf('CONTENT_SYNCED_FROM_SHEET', { entityId: mirror.id }))[0];
    check(e && e.userId === null && /caption/.test(e.description), 'a direct Google Sheets edit -> CONTENT_SYNCED_FROM_SHEET by the system');

    await act(item.id, 'submit_plan');
    await act(item.id, 'record_plan_feedback', { decision: 'changes_requested', feedback: 'Add prices' });
    check((await logsOf('CLIENT_FEEDBACK_RECORDED', { entityId: mirror.id }))[0]?.description.includes('changes requested — Add prices'), 'client feedback -> CLIENT_FEEDBACK_RECORDED with the feedback');
    check((await logsOf('REVISION_REQUESTED', { entityId: mirror.id }))[0]?.description.includes('revision 1 (plan)'), 'client changes -> REVISION_REQUESTED');
    await act(item.id, 'submit_plan');
    await act(item.id, 'record_plan_feedback', { decision: 'approved' });
    check((await logsOf('APPROVAL_RECORDED', { entityId: mirror.id }))[0]?.description.includes('approved the plan'), 'client approval -> APPROVAL_RECORDED');
    check((await logsOf('CONTENT_RECORD_PLAN_FEEDBACK', { entityId: mirror.id })).length === 2, 'each workflow step also has its stage-change entry');

    await act(item.id, 'assign_production', { designerId: designer.id });
    const prodTask = await prisma.task.findFirst({ where: { contentId: mirror.id, parentTaskId: { not: null } } });
    check((await logsOf('PRODUCTION_TASK_CREATED', { entityId: prodTask.id }))[0]?.description.includes('ZZL designer'), 'production assignment -> PRODUCTION_TASK_CREATED');
    await act(item.id, 'submit_production', {}, await login('designer'));
    await act(item.id, 'smm_review', { decision: 'changes_requested', feedback: 'Brighter' });
    check((await logsOf('REVISION_REQUESTED', { entityId: mirror.id }))[0]?.description.includes('SMM requested changes (internal)'), 'SMM rework -> REVISION_REQUESTED (internal)');

    // =======================================================================
    console.log('\n[6] Append-only');
    // =======================================================================
    const sample = (await logsOf('CREATE_CLIENT', { entityId: client.id }))[0];
    const tryIt = async (fn) => { try { await fn(); return 'allowed'; } catch { return 'blocked'; } };
    check(await tryIt(() => prisma.activityLog.delete({ where: { id: sample.id } })) === 'blocked', 'DELETE of an audit record is blocked by the database');
    check(await tryIt(() => prisma.activityLog.deleteMany({ where: { createdAt: { gte: startedAt } } })) === 'blocked', 'bulk DELETE is blocked');
    check(await tryIt(() => prisma.$executeRawUnsafe(`DELETE FROM activity_logs WHERE id = ${sample.id}`)) === 'blocked', 'raw SQL DELETE is blocked');
    check(await tryIt(() => prisma.activityLog.update({ where: { id: sample.id }, data: { description: 'rewritten' } })) === 'blocked', 'editing a description is blocked');
    check(await tryIt(() => prisma.activityLog.update({ where: { id: sample.id }, data: { userId: helper.id } })) === 'blocked', 'reassigning an entry to another user is blocked');
    check(await tryIt(() => prisma.activityLog.update({ where: { id: sample.id }, data: { createdAt: new Date(0) } })) === 'blocked', 'back-dating an entry is blocked');
    const intact = await prisma.activityLog.findUnique({ where: { id: sample.id } });
    check(intact && intact.description === sample.description && intact.userId === boss.id, 'the record is unchanged after every attempt');

    await login('helper'); // gives the helper an entry of their own
    const helperEntries = await prisma.activityLog.findMany({ where: { userId: helper.id }, select: { id: true, action: true, description: true } });
    await prisma.attendance.deleteMany({ where: { userId: helper.id } });
    await prisma.task.updateMany({ where: { assigneeId: helper.id }, data: { assigneeId: null } });
    await prisma.user.delete({ where: { id: helper.id } });
    const afterDelete = await prisma.activityLog.findMany({ where: { id: { in: helperEntries.map((x) => x.id) } } });
    check(helperEntries.length > 0 && afterDelete.length === helperEntries.length
      && afterDelete.every((x) => x.userId === null && helperEntries.some((h) => h.id === x.id && h.description === x.description)),
    'deleting an employee keeps every one of their entries, unchanged except user -> null', { before: helperEntries.length, after: afterDelete.length });

    const noDeleteRoute = await call('DELETE', `/activity-logs/${sample.id}`, { token: A });
    check(noDeleteRoute.status === 404 && (await prisma.activityLog.findUnique({ where: { id: sample.id } })), 'there is no API to delete a log entry (404)');

    // =======================================================================
    console.log('\n[7] Admin viewing and filtering');
    // =======================================================================
    const q = async (qs, token = A) => call('GET', `/activity-logs?limit=200&from=${TODAY}&${qs}`, { token });
    let r = await q(`userId=${boss.id}`);
    check(r.status === 200 && r.data.logs.length > 0 && r.data.logs.every((l) => l.user?.id === boss.id), 'filter by user');
    const first = r.data.logs[0];
    check(first.label && first.category && 'ipAddress' in first && 'createdAt' in first && 'entityType' in first && 'entityId' in first, 'entries carry label, category, entity, IP and timestamp');
    r = await q('action=TASK_REASSIGNED');
    check(r.data.logs.length >= 2 && r.data.logs.every((l) => l.action === 'TASK_REASSIGNED'), 'filter by action');
    r = await q('category=employees');
    check(r.data.logs.length >= 5 && r.data.logs.every((l) => l.category === 'employees'), 'filter by category');
    r = await q(`entityType=task&entityId=${task.id}`);
    check(r.data.logs.length >= 7 && r.data.logs.every((l) => l.entityType === 'task' && l.entityId === task.id) && r.data.logs[0].link === `/tasks/${task.id}`, 'filter by entity + link to it', r.data.logs.length);
    r = await q(`search=${encodeURIComponent('Add prices')}`);
    // The feedback text appears in both the feedback and the revision entry.
    check(r.data.logs.length === 2 && r.data.logs.map((l) => l.action).sort().join() === 'CLIENT_FEEDBACK_RECORDED,REVISION_REQUESTED', 'search in descriptions', r.data.logs.map((l) => l.action));
    r = await q('system=true');
    check(r.data.logs.length >= 2 && r.data.logs.every((l) => l.user === null), 'filter system entries (auto-close, sheet sync)');
    r = await q('category=content&entityType=content');
    check(r.data.logs.every((l) => l.link === '/content'), 'content entries link to the calendar page, never by id');
    const page1 = await call('GET', `/activity-logs?limit=5&page=1&from=${TODAY}`, { token: A });
    const page2 = await call('GET', `/activity-logs?limit=5&page=2&from=${TODAY}`, { token: A });
    check(page1.data.logs.length === 5 && page2.data.pagination.hasPrev && page1.data.logs.every((l) => !page2.data.logs.some((m) => m.id === l.id)), 'pagination, no overlap');
    const times = page1.data.logs.map((l) => new Date(l.createdAt).getTime());
    check(times.every((t, i) => i === 0 || t <= times[i - 1]), 'newest first');
    check((await call('GET', `/activity-logs?from=${day(1)}`, { token: A })).data.pagination.total === 0, 'date range: tomorrow has nothing');
    check((await call('GET', '/activity-logs?from=2026-02-30', { token: A })).status === 400, 'invalid date -> 400');
    const one = await call('GET', `/activity-logs/${sample.id}`, { token: A });
    check(one.status === 200 && one.data.log.id === sample.id, 'view a single entry');
    const opts = await call('GET', '/activity-logs/options', { token: A });
    check(opts.data.categories.includes('attendance') && opts.data.actions.some((a) => a.action === 'REVISION_REQUESTED'), 'options list categories and actions');

    const WK2 = await login('worker');
    check((await call('GET', '/activity-logs', { token: WK2 })).status === 403, 'employee cannot view activity logs (403)');
    check((await call('GET', `/activity-logs/${sample.id}`, { token: S })).status === 403, 'SMM employee cannot view an entry (403)');
    check((await call('GET', '/activity-logs')).status === 401, 'unauthenticated -> 401');

    console.log('\n[8] A rejected change writes no log');
    const before = await prisma.activityLog.count({ where: { createdAt: { gte: startedAt } } });
    const bad = await call('POST', '/tasks', { token: A, body: { title: `${T} bad dates`, startDate: day(5), dueDate: day(1) } });
    check(bad.status === 400 && (await prisma.activityLog.count({ where: { createdAt: { gte: startedAt } } })) === before, 'no entry for a rejected request');
  } catch (err) {
    failed++;
    console.error('UNEXPECTED:', err);
  } finally {
    await cleanup().catch((err) => console.error('cleanup failed', err));
    await backend.stop();
    await emu.stop();
    await prisma.$disconnect();
  }

  console.log(`\n================  ${passed} passed, ${failed} failed  ================\n`);
  if (failed) process.exitCode = 1;
})();
