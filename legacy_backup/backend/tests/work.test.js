/**
 * Phases 5–7 acceptance tests: clients, projects, tasks — CRUD, workflow, and
 * admin vs. employee permissions, over HTTP against a running API.
 *
 * Every record it creates is prefixed "ZZ7" and removed at the end.
 *   npm run test:work
 */
const { PrismaClient } = require('@prisma/client');
const { purgeActivityLogs } = require('./support/purgeActivity');
const bcrypt = require('bcryptjs');

const BASE = 'http://localhost:5000/api';
const prisma = new PrismaClient();
const P = 'ZZ7';

let passed = 0;
let failed = 0;
const ok = (m) => { passed++; console.log('  PASS -', m); };
const bad = (m, extra) => {
  failed++;
  console.log('  FAIL -', m, extra !== undefined ? ':: ' + JSON.stringify(extra).slice(0, 400) : '');
};
const check = (cond, m, extra) => (cond ? ok(m) : bad(m, extra));

async function call(method, path, { token, body } = {}) {
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  let json = null;
  try { json = await res.json(); } catch { /* empty */ }
  return { status: res.status, body: json, data: json?.data };
}

const iso = (offsetDays) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
};

async function cleanup() {
  const clients = await prisma.client.findMany({ where: { name: { startsWith: P } }, select: { id: true } });
  const clientIds = clients.map((c) => c.id);
  const projects = await prisma.project.findMany({
    where: { OR: [{ name: { startsWith: P } }, { clientId: { in: clientIds } }] },
    select: { id: true },
  });
  const projectIds = projects.map((p) => p.id);
  const tasks = await prisma.task.findMany({
    where: { OR: [{ title: { startsWith: P } }, { projectId: { in: projectIds } }, { clientId: { in: clientIds } }] },
    select: { id: true },
  });
  const taskIds = tasks.map((t) => t.id);

  await prisma.task.updateMany({ where: { parentTaskId: { in: taskIds } }, data: { parentTaskId: null } });
  await prisma.task.deleteMany({ where: { id: { in: taskIds } } });
  await prisma.project.deleteMany({ where: { id: { in: projectIds } } });
  await prisma.client.deleteMany({ where: { id: { in: clientIds } } });
  await purgeActivityLogs(prisma, {
    where: {
      OR: [
        { description: { contains: P } },
        { entityType: 'task', entityId: { in: taskIds } },
        { entityType: 'project', entityId: { in: projectIds } },
        { entityType: 'client', entityId: { in: clientIds } },
      ],
    },
  });
  await prisma.user.deleteMany({ where: { username: { startsWith: 'zz7_' } } });
}

async function makeEmployee(username, status = 'active') {
  const role = await prisma.role.findUniqueOrThrow({ where: { name: 'employee' } });
  const user = await prisma.user.create({
    data: {
      name: `${P} ${username}`,
      username,
      email: `${username}@sage.local`,
      passwordHash: await bcrypt.hash('Emp@12345', 12),
      roleId: role.id,
      status,
    },
  });
  if (status !== 'active') return { user, token: null };
  const login = await call('POST', '/auth/login', { body: { identifier: username, password: 'Emp@12345' } });
  return { user, token: login.data?.token };
}

(async () => {
  await cleanup();

  const adminLogin = await call('POST', '/auth/login', {
    body: { identifier: process.env.SEED_ADMIN_USERNAME || 'admin', password: process.env.SEED_ADMIN_PASSWORD },
  });
  const A = adminLogin.data?.token;
  if (!A) { console.error('Cannot log in as admin', adminLogin.body); process.exit(1); }

  const emp1 = await makeEmployee('zz7_emp1');
  const emp2 = await makeEmployee('zz7_emp2');
  const inactive = await makeEmployee('zz7_gone', 'inactive');
  const dept = await prisma.department.findFirstOrThrow({ orderBy: { id: 'asc' } });

  // =========================================================================
  console.log('\n=== PHASE 5 — CLIENTS ===');
  // =========================================================================

  console.log('\n[5.1] Create / view / edit');
  const c1 = await call('POST', '/clients', {
    token: A,
    body: {
      name: `${P} Acme Foods`, contactPerson: 'Priya', phone: '+91 90000 11111',
      email: 'PRIYA@ACME.TEST', address: 'Chennai', startDate: '2026-01-10', notes: 'Retainer',
    },
  });
  const clientId = c1.data?.client?.id;
  check(c1.status === 201 && clientId, 'admin creates a client (201)', c1.body);
  check(/^CL\d{3,}$/.test(c1.data?.client?.clientCode || ''), `client code auto-generated (${c1.data?.client?.clientCode})`);
  check(c1.data?.client?.status === 'active', 'default status is active');
  check(c1.data?.client?.email === 'priya@acme.test', 'email normalised to lowercase');

  const view = await call('GET', `/clients/${clientId}`, { token: A });
  check(view.status === 200 && view.data.client.contactPerson === 'Priya', 'admin views the client');

  const edit = await call('PUT', `/clients/${clientId}`, { token: A, body: { contactPerson: 'Priya R', phone: '' } });
  check(edit.data?.client?.contactPerson === 'Priya R' && edit.data.client.phone === null, 'edit persists; blank phone -> null');

  console.log('\n[5.2] Validation');
  for (const [label, body] of [
    ['missing name', { contactPerson: 'x' }],
    ['1-char name', { name: 'A' }],
    ['bad email', { name: `${P} Bad`, email: 'nope' }],
    ['bad status', { name: `${P} Bad`, status: 'archived' }],
    ['letters in phone', { name: `${P} Bad`, phone: 'call me' }],
    ['bad date', { name: `${P} Bad`, startDate: '15/01/2026' }],
  ]) {
    const r = await call('POST', '/clients', { token: A, body });
    check(r.status === 400, `${label} -> 400`, r.body);
  }
  const dupCode = await call('POST', '/clients', { token: A, body: { name: `${P} Dup`, clientCode: c1.data.client.clientCode } });
  check(dupCode.status === 400, 'duplicate client code -> 400');

  console.log('\n[5.3] Status management — all four statuses');
  for (const s of ['on_hold', 'completed', 'inactive', 'active']) {
    const r = await call('PATCH', `/clients/${clientId}/status`, { token: A, body: { status: s } });
    check(r.data?.client?.status === s, `status -> ${s}`, r.body);
  }

  console.log('\n[5.4] Search / filter / pagination');
  for (let i = 1; i <= 6; i += 1) {
    await call('POST', '/clients', {
      token: A,
      body: { name: `${P} Bulk ${i}`, status: i % 2 ? 'on_hold' : 'active', contactPerson: i === 3 ? 'Zeke Unique' : 'Someone' },
    });
  }
  const s1 = await call('GET', `/clients?search=${encodeURIComponent('Zeke Unique')}`, { token: A });
  check(s1.data?.pagination?.total === 1, 'search by contact person finds 1');
  const s2 = await call('GET', `/clients?search=${P}%20Bulk&status=on_hold`, { token: A });
  check(s2.data?.pagination?.total === 3 && s2.data.clients.every((c) => c.status === 'on_hold'), 'search + status filter (3 on_hold)');
  const pg = await call('GET', `/clients?search=${P}%20Bulk&limit=4&page=2&sortBy=name&sortDir=asc`, { token: A });
  check(pg.data?.pagination?.total === 6 && pg.data.clients.length === 2 && pg.data.pagination.totalPages === 2, 'pagination 6 rows / limit 4 -> page 2 has 2');

  // =========================================================================
  console.log('\n=== PHASE 6 — PROJECTS ===');
  // =========================================================================

  console.log('\n[6.1] Create with department, team, dates, priority, status, description, notes');
  const p1 = await call('POST', '/projects', {
    token: A,
    body: {
      name: `${P} Website Revamp`, clientId, departmentId: dept.id,
      memberIds: [emp1.user.id], startDate: iso(-30), endDate: iso(-1),
      priority: 'high', status: 'in_progress', description: 'Full redesign', notes: 'Kickoff done',
    },
  });
  const projectId = p1.data?.project?.id;
  const pr = p1.data?.project;
  check(p1.status === 201 && projectId, 'admin creates a project (201)', p1.body);
  check(pr?.client?.id === clientId && pr?.department?.id === dept.id && pr?.priority === 'high'
    && pr?.status === 'in_progress' && pr?.description === 'Full redesign' && pr?.notes === 'Kickoff done',
  'all project fields persisted', pr);
  check(/^PRJ\d{3,}$/.test(pr?.projectCode || ''), `project code auto-generated (${pr?.projectCode})`);

  console.log('\n[6.2] Project validation');
  for (const [label, body, code] of [
    ['no client', { name: `${P} X` }],
    ['unknown client', { name: `${P} X`, clientId: 999999 }],
    ['end before start', { name: `${P} X`, clientId, startDate: iso(5), endDate: iso(1) }, 'INVALID_DATE_RANGE'],
    ['inactive member', { name: `${P} X`, clientId, memberIds: [inactive.user.id] }, 'INACTIVE_MEMBER'],
    ['unknown member', { name: `${P} X`, clientId, memberIds: [999999] }, 'INVALID_MEMBER'],
    ['bad priority', { name: `${P} X`, clientId, priority: 'critical' }],
    ['bad status', { name: `${P} X`, clientId, status: 'done' }],
  ]) {
    const r = await call('POST', '/projects', { token: A, body });
    check(r.status === 400 && (!code || r.body.code === code), `${label} -> 400${code ? ` ${code}` : ''}`, r.body);
  }

  console.log('\n[6.3] Edit, statuses, team');
  const e1 = await call('PUT', `/projects/${projectId}`, { token: A, body: { notes: 'Phase 2 approved', priority: 'urgent' } });
  check(e1.data?.project?.notes === 'Phase 2 approved' && e1.data.project.priority === 'urgent', 'edit notes + priority');

  for (const s of ['not_started', 'pending_approval', 'revision_required', 'on_hold', 'cancelled', 'completed']) {
    const r = await call('PUT', `/projects/${projectId}`, { token: A, body: { status: s } });
    check(r.data?.project?.status === s, `project status -> ${s}`, r.body);
  }
  const done = await call('GET', `/projects/${projectId}`, { token: A });
  check(!!done.data?.project?.completedAt, 'completedAt set when status becomes completed');
  const reopen = await call('PUT', `/projects/${projectId}`, { token: A, body: { status: 'in_progress' } });
  check(reopen.data?.project?.completedAt === null, 'completedAt cleared when reopened');

  const team = await call('PUT', `/projects/${projectId}/members`, { token: A, body: { memberIds: [emp1.user.id, emp2.user.id] } });
  check(team.data?.team?.length === 2, 'assign employees: team now 2');
  const team2 = await call('PUT', `/projects/${projectId}/members`, { token: A, body: { memberIds: [emp1.user.id] } });
  check(team2.data?.team?.length === 1 && team2.data.team[0].user.id === emp1.user.id, 'removing a member works (team back to 1)');

  // =========================================================================
  console.log('\n=== PHASE 7 — TASKS ===');
  // =========================================================================

  console.log('\n[7.1] Create + assign + deadline');
  const t1 = await call('POST', '/tasks', {
    token: A,
    body: {
      title: `${P} Homepage design`, projectId, assigneeId: emp1.user.id, departmentId: dept.id,
      priority: 'high', dueDate: iso(-2), dueTime: '17:30', description: 'Hero + nav', notes: 'Use brand kit',
    },
  });
  const taskId = t1.data?.task?.id;
  const tk = t1.data?.task;
  check(t1.status === 201 && taskId, 'admin creates a task (201)', t1.body);
  check(tk?.client?.id === clientId, 'client derived from the project');
  check(tk?.assignee?.id === emp1.user.id && tk?.priority === 'high' && tk?.status === 'to_do', 'assignee, priority, default status');
  check(tk?.dueDate?.startsWith(iso(-2)) && tk?.dueTime?.slice(11, 16) === '17:30', 'deadline date + time stored');
  check(/^TSK\d{4,}$/.test(tk?.taskCode || ''), `task code auto-generated (${tk?.taskCode})`);

  const t2 = await call('POST', '/tasks', { token: A, body: { title: `${P} Emp2 private task`, clientId, assigneeId: emp2.user.id, dueDate: iso(3) } });
  const task2Id = t2.data?.task?.id;
  check(t2.status === 201, 'task without a project (client only)');
  const t3 = await call('POST', '/tasks', { token: A, body: { title: `${P} Copy for about page`, projectId, dueDate: iso(4), priority: 'low' } });
  const task3Id = t3.data?.task?.id;

  console.log('\n[7.2] Task validation');
  const other = await call('POST', '/clients', { token: A, body: { name: `${P} Other Co` } });
  for (const [label, body, code] of [
    ['no title', { projectId }],
    ['project/client mismatch', { title: `${P} X`, projectId, clientId: other.data.client.id }, 'CLIENT_PROJECT_MISMATCH'],
    ['inactive assignee', { title: `${P} X`, assigneeId: inactive.user.id }, 'INACTIVE_ASSIGNEE'],
    ['due before start', { title: `${P} X`, startDate: iso(5), dueDate: iso(1) }, 'INVALID_DATE_RANGE'],
    ['bad due time', { title: `${P} X`, dueTime: '25:00' }],
    ['bad status', { title: `${P} X`, status: 'blocked' }],
    ['bad priority', { title: `${P} X`, priority: 'p1' }],
  ]) {
    const r = await call('POST', '/tasks', { token: A, body });
    check(r.status === 400 && (!code || r.body.code === code), `${label} -> 400${code ? ` ${code}` : ''}`, r.body);
  }

  console.log('\n[7.3] Admin workflow: status, priority, reassign, notes, comments, history');
  for (const s of ['in_progress', 'waiting', 'pending_approval', 'revision_required', 'cancelled', 'to_do']) {
    const r = await call('PATCH', `/tasks/${taskId}/status`, { token: A, body: { status: s } });
    check(r.data?.task?.status === s, `task status -> ${s}`, r.body);
  }
  const pri = await call('PATCH', `/tasks/${taskId}/priority`, { token: A, body: { priority: 'urgent' } });
  check(pri.data?.task?.priority === 'urgent', 'change priority -> urgent');
  const re = await call('PATCH', `/tasks/${taskId}/assign`, { token: A, body: { assigneeId: emp2.user.id } });
  check(re.data?.task?.assignee?.id === emp2.user.id, 'reassign to emp2');
  const back = await call('PATCH', `/tasks/${taskId}/assign`, { token: A, body: { assigneeId: emp1.user.id } });
  check(back.data?.task?.assignee?.id === emp1.user.id, 'reassign back to emp1');
  const deadline = await call('PUT', `/tasks/${taskId}`, { token: A, body: { dueDate: iso(-3), notes: 'Admin note' } });
  check(deadline.data?.task?.dueDate?.startsWith(iso(-3)) && deadline.data.task.notes === 'Admin note', 'set deadline + notes via edit');
  const cm = await call('POST', `/tasks/${taskId}/comments`, { token: A, body: { comment: 'Please prioritise' } });
  check(cm.status === 201 && cm.data.comment.user.name, 'admin comment added');
  const emptyCm = await call('POST', `/tasks/${taskId}/comments`, { token: A, body: { comment: '   ' } });
  check(emptyCm.status === 400, 'blank comment rejected');

  const hist = await call('GET', `/tasks/${taskId}/history`, { token: A });
  const fields = (hist.data?.history || []).map((h) => h.fieldName);
  check(fields.includes('created') && fields.filter((f) => f === 'status').length === 6, 'history: created + 6 status changes', fields);
  check(fields.includes('priority') && fields.filter((f) => f === 'assignee').length === 2, 'history: priority + 2 reassignments');
  check(fields.includes('dueDate') && fields.includes('notes'), 'history: deadline + notes');
  const reassign = hist.data.history.find((h) => h.fieldName === 'assignee' && h.newValue === emp2.user.name);
  check(reassign?.oldValue === emp1.user.name && reassign?.changedBy?.id, 'history stores readable names and who changed it', reassign);

  const noop = await call('PATCH', `/tasks/${taskId}/priority`, { token: A, body: { priority: 'urgent' } });
  const hist2 = await call('GET', `/tasks/${taskId}/history`, { token: A });
  check(noop.status === 200 && hist2.data.history.length === hist.data.history.length, 'no-op change writes no history row');

  console.log('\n[7.4] Search / filters / pagination');
  const byProject = await call('GET', `/tasks?projectId=${projectId}`, { token: A });
  check(byProject.data?.pagination?.total === 2, 'filter by project (2)', byProject.data?.pagination);
  const overdue = await call('GET', `/tasks?overdue=true&clientId=${clientId}`, { token: A });
  check(overdue.data?.tasks?.length === 1 && overdue.data.tasks[0].id === taskId && overdue.data.tasks[0].isOverdue, 'overdue filter + isOverdue flag');
  const byPriority = await call('GET', `/tasks?clientId=${clientId}&priority=low`, { token: A });
  check(byPriority.data?.pagination?.total === 1, 'filter by priority');
  const unassigned = await call('GET', `/tasks?clientId=${clientId}&assigneeId=none`, { token: A });
  check(unassigned.data?.tasks?.every((t) => t.assignee === null) && unassigned.data.pagination.total === 1, 'filter unassigned');
  const search = await call('GET', `/tasks?search=${encodeURIComponent('Homepage')}&clientId=${clientId}`, { token: A });
  check(search.data?.pagination?.total === 1, 'search by title');
  const range = await call('GET', `/tasks?clientId=${clientId}&dueFrom=${iso(0)}&dueTo=${iso(10)}`, { token: A });
  check(range.data?.pagination?.total === 2, 'due date range filter (2)', range.data?.pagination);
  const page = await call('GET', `/tasks?clientId=${clientId}&limit=2&page=2&sortBy=title`, { token: A });
  check(page.data?.pagination?.total === 3 && page.data.tasks.length === 1, 'pagination 3 tasks / limit 2 -> page 2 has 1');

  // =========================================================================
  console.log('\n=== EMPLOYEE PERMISSIONS ===');
  // =========================================================================
  const E1 = emp1.token;
  const E2 = emp2.token;

  console.log('\n[P.1] Clients — read scoped, no writes');
  const eList = await call('GET', '/clients?limit=100', { token: E1 });
  const eIds = (eList.data?.clients || []).map((c) => c.id);
  check(eIds.includes(clientId) && !eIds.includes(other.data.client.id), 'employee sees only clients their work touches');
  const eOther = await call('GET', `/clients/${other.data.client.id}`, { token: E1 });
  check(eOther.status === 404, 'out-of-scope client -> 404 (existence not revealed)');
  for (const [m, path, body] of [
    ['POST', '/clients', { name: `${P} Emp client` }],
    ['PUT', `/clients/${clientId}`, { name: `${P} hacked` }],
    ['PATCH', `/clients/${clientId}/status`, { status: 'inactive' }],
    ['DELETE', `/clients/${clientId}`, null],
  ]) {
    const r = await call(m, path, { token: E1, body });
    check(r.status === 403, `employee ${m} ${path.replace(/\d+/, ':id')} -> 403`, r.body);
  }

  console.log('\n[P.2] Projects — member sees, non-member does not, no writes');
  const mProj = await call('GET', `/projects/${projectId}/detail`, { token: E1 });
  check(mProj.status === 200, 'team member opens project detail');
  const e2ProjList = await call('GET', `/projects?clientId=${clientId}`, { token: E2 });
  check(e2ProjList.data?.pagination?.total === 0, 'non-member without tasks in it sees no project');
  const e2Proj = await call('GET', `/projects/${projectId}`, { token: E2 });
  check(e2Proj.status === 404, 'non-member project detail -> 404');
  for (const [m, path, body] of [
    ['POST', '/projects', { name: `${P} emp proj`, clientId }],
    ['PUT', `/projects/${projectId}`, { status: 'completed' }],
    ['PUT', `/projects/${projectId}/members`, { memberIds: [emp1.user.id, emp2.user.id] }],
    ['DELETE', `/projects/${projectId}`, null],
  ]) {
    const r = await call(m, path, { token: E1, body });
    check(r.status === 403, `employee ${m} ${path.replace(/\d+/, ':id')} -> 403`, r.body);
  }

  console.log('\n[P.3] Tasks — visibility');
  const e1Tasks = await call('GET', `/tasks?clientId=${clientId}&limit=100`, { token: E1 });
  const e1TaskIds = (e1Tasks.data?.tasks || []).map((t) => t.id);
  check(e1TaskIds.includes(taskId) && e1TaskIds.includes(task3Id), 'emp1 sees own task + unassigned task in their project');
  check(!e1TaskIds.includes(task2Id), "emp1 does not see emp2's non-project task");
  const peek = await call('GET', `/tasks/${task2Id}`, { token: E1 });
  check(peek.status === 404, "emp1 opening emp2's task -> 404");
  const mine = await call('GET', `/tasks?mine=true&clientId=${clientId}`, { token: E1 });
  check(mine.data?.tasks?.length === 1 && mine.data.tasks[0].id === taskId, 'mine=true returns only tasks assigned to me');

  console.log('\n[P.4] Tasks — employee on their own task');
  const own = await call('GET', `/tasks/${taskId}`, { token: E1 });
  check(own.data?.permissions?.canChangeStatus === true && own.data.permissions.canEdit === false
    && own.data.permissions.canAssign === false, 'permissions block reflects employee rights', own.data?.permissions);
  for (const s of ['in_progress', 'waiting', 'pending_approval', 'completed']) {
    const r = await call('PATCH', `/tasks/${taskId}/status`, { token: E1, body: { status: s } });
    check(r.status === 200 && r.data.task.status === s, `employee sets own task -> ${s}`, r.body);
  }
  const completed = await call('GET', `/tasks/${taskId}`, { token: A });
  check(!!completed.data?.task?.completedAt, 'completedAt set when employee completes');
  for (const s of ['cancelled', 'revision_required']) {
    const r = await call('PATCH', `/tasks/${taskId}/status`, { token: E1, body: { status: s } });
    check(r.status === 403 && r.body.code === 'STATUS_NOT_PERMITTED', `employee cannot set ${s} (403)`, r.body);
  }
  const notes = await call('PUT', `/tasks/${taskId}`, { token: E1, body: { notes: 'Uploaded v2 to drive' } });
  check(notes.status === 200 && notes.data.task.notes === 'Uploaded v2 to drive', 'employee updates notes on own task');
  const title = await call('PUT', `/tasks/${taskId}`, { token: E1, body: { title: 'I renamed it', notes: 'x' } });
  check(title.status === 403 && title.body.code === 'FIELD_NOT_PERMITTED', 'employee cannot edit title (403, nothing saved)', title.body);
  const after = await call('GET', `/tasks/${taskId}`, { token: A });
  check(after.data.task.title === `${P} Homepage design` && after.data.task.notes === 'Uploaded v2 to drive', 'rejected edit left the task untouched');
  for (const [label, body] of [['dueDate', { dueDate: iso(30) }], ['assigneeId', { assigneeId: emp1.user.id }], ['priority', { priority: 'low' }]]) {
    const r = await call('PUT', `/tasks/${taskId}`, { token: E1, body });
    check(r.status === 403, `employee cannot change ${label} via edit (403)`);
  }
  const ec = await call('POST', `/tasks/${taskId}/comments`, { token: E1, body: { comment: 'Done, please review' } });
  check(ec.status === 201, 'employee comments on own task');
  const eh = await call('GET', `/tasks/${taskId}/history`, { token: E1 });
  check(eh.status === 200 && eh.data.history.some((h) => h.changedBy?.id === emp1.user.id), 'employee views history incl. own changes');

  console.log("\n[P.5] Tasks — employee on a task that isn't theirs");
  const s3 = await call('PATCH', `/tasks/${task3Id}/status`, { token: E1, body: { status: 'in_progress' } });
  check(s3.status === 403 && s3.body.code === 'NOT_ASSIGNEE', 'visible but unassigned task: status change -> 403 NOT_ASSIGNEE', s3.body);
  const n3 = await call('PUT', `/tasks/${task3Id}`, { token: E1, body: { notes: 'sneaky' } });
  check(n3.status === 403, 'visible but unassigned task: notes edit -> 403');
  const c3 = await call('POST', `/tasks/${task3Id}/comments`, { token: E1, body: { comment: 'Can I take this?' } });
  check(c3.status === 201, 'team member may still comment on a project task');
  const outOfScope = await call('PATCH', `/tasks/${task2Id}/status`, { token: E1, body: { status: 'completed' } });
  check(outOfScope.status === 404, "out-of-scope task: status change -> 404");
  for (const [m, path, body] of [
    ['POST', '/tasks', { title: `${P} emp-created`, projectId }],
    ['PATCH', `/tasks/${taskId}/assign`, { assigneeId: emp2.user.id }],
    ['PATCH', `/tasks/${taskId}/priority`, { priority: 'low' }],
    ['DELETE', `/tasks/${taskId}`, null],
  ]) {
    const r = await call(m, path, { token: E1, body });
    check(r.status === 403, `employee ${m} ${path.replace(/\d+/, ':id')} -> 403`, r.body);
  }

  console.log('\n[P.6] Cancelled task cannot be reopened by the employee');
  await call('PATCH', `/tasks/${taskId}/status`, { token: A, body: { status: 'cancelled' } });
  const reopenE = await call('PATCH', `/tasks/${taskId}/status`, { token: E1, body: { status: 'in_progress' } });
  check(reopenE.status === 403 && reopenE.body.code === 'TASK_CANCELLED', 'employee cannot reopen a cancelled task', reopenE.body);
  await call('PATCH', `/tasks/${taskId}/status`, { token: A, body: { status: 'completed' } });

  console.log('\n[P.7] Employee assigned a task in a project they are not on');
  const cross = await call('POST', '/tasks', { token: A, body: { title: `${P} Cross task`, projectId, assigneeId: emp2.user.id } });
  const e2See = await call('GET', `/projects/${projectId}`, { token: E2 });
  check(e2See.status === 200, 'holding a task in a project makes that project visible');
  const e2Detail = await call('GET', `/projects/${projectId}/detail`, { token: E2 });
  const e2DetailTaskIds = (e2Detail.data?.tasks || []).map((t) => t.id);
  check(e2DetailTaskIds.length === 1 && e2DetailTaskIds[0] === cross.data.task.id, "...but only their own task inside it, not the team's");
  check(e2Detail.data?.progress?.totalTasks === 3, 'progress still counts the whole project (3 tasks)', e2Detail.data?.progress);
  check(Array.isArray(e2Detail.data?.activity) && e2Detail.data.activity.length === 0, 'activity log hidden from employees');

  // =========================================================================
  console.log('\n=== DETAIL PAGES ===');
  // =========================================================================

  console.log('\n[D.1] Project detail payload');
  const d = await call('GET', `/projects/${projectId}/detail`, { token: A });
  const dd = d.data;
  check(dd?.project?.client?.id === clientId, 'detail: client');
  check(dd?.team?.length === 1 && dd.team[0].user.id === emp1.user.id, 'detail: team');
  check(dd?.tasks?.length === 3, 'detail: tasks (3)');
  check(Array.isArray(dd?.content), 'detail: content section present');
  // End date was yesterday and the project is still open, so it is overdue.
  check(dd?.deadlines?.isOverdue === true && dd?.deadlines?.daysRemaining === -1, 'detail: deadlines (overdue by 1 day)', dd?.deadlines);
  check(dd?.progress?.completedTasks === 1 && dd?.progress?.percent === 33, 'detail: progress 1/3 = 33%', dd?.progress);
  check(Array.isArray(dd?.communications), 'detail: communications section present');
  // Capped at the 25 most recent; with this many task changes they are all task events.
  check(dd?.activity?.length === 25 && dd.activity.every((a) => a.entityType === 'task' || (a.entityType === 'project' && a.entityId === projectId)), 'detail: activity (latest 25, project + its tasks only)', dd?.activity?.length);

  console.log('\n[D.2] Client 360° payload');
  const c360 = await call('GET', `/clients/${clientId}/overview`, { token: A });
  const cs = c360.data;
  check(cs?.client?.id === clientId && cs?.summary?.projectCount === 1, '360: client + project count');
  check(cs?.summary?.taskCount === 4 && cs?.summary?.completedTaskCount === 1, '360: task counts (4 total, 1 completed)', cs?.summary);
  check(cs?.recentTasks?.length === 4 && Array.isArray(cs?.communications) && cs?.activity?.length > 0, '360: recent tasks, communications, activity');
  const e2360 = await call('GET', `/clients/${clientId}/overview`, { token: E2 });
  check(e2360.data?.summary?.taskCount === 2 && e2360.data.recentTasks.every((t) => t.assignee?.id === emp2.user.id), '360 for an employee is scoped to their own tasks', e2360.data?.summary);

  console.log('\n[D.3] Moving a project to another client moves its tasks');
  const move = await call('PUT', `/projects/${projectId}`, { token: A, body: { clientId: other.data.client.id } });
  const movedTasks = await prisma.task.findMany({ where: { projectId }, select: { clientId: true } });
  check(move.status === 200 && movedTasks.every((t) => t.clientId === other.data.client.id), 'all project tasks now belong to the new client');
  await call('PUT', `/projects/${projectId}`, { token: A, body: { clientId } });

  // =========================================================================
  console.log('\n=== DELETE RULES ===');
  // =========================================================================
  const delClientBlocked = await call('DELETE', `/clients/${clientId}`, { token: A });
  check(delClientBlocked.status === 409 && delClientBlocked.body.code === 'CLIENT_HAS_WORK', 'client with projects/tasks -> 409', delClientBlocked.body);
  const delProjBlocked = await call('DELETE', `/projects/${projectId}`, { token: A });
  check(delProjBlocked.status === 409 && delProjBlocked.body.code === 'PROJECT_HAS_TASKS', 'project with tasks -> 409');

  const parent = await call('POST', '/tasks', { token: A, body: { title: `${P} Parent`, clientId } });
  const child = await prisma.task.create({ data: { title: `${P} Child`, parentTaskId: parent.data.task.id, clientId } });
  const delParent = await call('DELETE', `/tasks/${parent.data.task.id}`, { token: A });
  const orphan = await prisma.task.findUnique({ where: { id: child.id } });
  check(delParent.status === 200 && orphan && orphan.parentTaskId === null, 'deleting a parent task detaches its subtask instead of failing');

  const delTask = await call('DELETE', `/tasks/${task3Id}`, { token: A });
  const leftComments = await prisma.taskComment.count({ where: { taskId: task3Id } });
  const leftHistory = await prisma.taskHistory.count({ where: { taskId: task3Id } });
  check(delTask.status === 200 && leftComments === 0 && leftHistory === 0, 'task delete cascades its comments + history');
  const goneTask = await call('GET', `/tasks/${task3Id}`, { token: A });
  check(goneTask.status === 404, 'deleted task -> 404');

  const emptyProj = await call('POST', '/projects', { token: A, body: { name: `${P} Empty`, clientId: other.data.client.id } });
  const delEmptyProj = await call('DELETE', `/projects/${emptyProj.data.project.id}`, { token: A });
  check(delEmptyProj.status === 200, 'project without tasks can be deleted');
  const lonely = await call('POST', '/clients', { token: A, body: { name: `${P} Lonely` } });
  const delLonely = await call('DELETE', `/clients/${lonely.data.client.id}`, { token: A });
  const gone = await call('GET', `/clients/${lonely.data.client.id}`, { token: A });
  check(delLonely.status === 200 && gone.status === 404, 'client without work can be deleted, then 404');

  const unauth = await call('GET', '/tasks');
  check(unauth.status === 401, 'unauthenticated GET /tasks -> 401');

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
