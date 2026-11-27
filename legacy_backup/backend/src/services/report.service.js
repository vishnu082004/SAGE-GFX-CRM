const { prisma } = require('../config/database');
const ApiError = require('../utils/ApiError');
const attendance = require('./attendance.service');
const W = require('../utils/workDefinitions');

/**
 * Monthly reports (employee, client, department), all from live data.
 *
 * WHICH TASKS BELONG TO A MONTH
 *   A task counts in the month its DUE DATE falls in. A task with no due date
 *   counts in the month it was CREATED. Each task therefore appears in exactly
 *   one month. Status figures (completed, pending, overdue…) are the task's
 *   status when the report is generated — there are no historical snapshots.
 *   "Completed in month" separately counts tasks whose completion timestamp
 *   falls in the month, whatever their due date.
 *
 * Content counts in the month of its content date; revisions and
 * communications in the month they were created / took place.
 *
 * Definitions of pending, overdue, completion rate etc.: utils/workDefinitions.js.
 * Internal database ids are included for linking in the app and stripped by the
 * exporters.
 */

const BUSINESS_OFFSET = '+05:30'; // Asia/Kolkata

function monthRange(month) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month || '')) {
    throw ApiError.badRequest('month must be YYYY-MM', 'INVALID_MONTH');
  }
  const [y, m] = month.split('-').map(Number);
  if (y < 2000 || y > 2100) throw ApiError.badRequest('month is out of range', 'INVALID_MONTH');
  const nextKey = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
  return {
    month,
    label: new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }),
    // DATE columns (stored at UTC midnight)
    dateStart: new Date(`${month}-01T00:00:00.000Z`),
    dateEnd: new Date(`${nextKey}-01T00:00:00.000Z`),
    // Timestamps, as calendar days in the business timezone
    instantStart: new Date(`${month}-01T00:00:00${BUSINESS_OFFSET}`),
    instantEnd: new Date(`${nextKey}-01T00:00:00${BUSINESS_OFFSET}`),
  };
}

const today = () => attendance.businessDateKey();

function tasksInMonth(r) {
  return {
    OR: [
      { dueDate: { gte: r.dateStart, lt: r.dateEnd } },
      { dueDate: null, createdAt: { gte: r.instantStart, lt: r.instantEnd } },
    ],
  };
}

const TASK_SELECT = {
  id: true,
  taskCode: true,
  title: true,
  status: true,
  priority: true,
  dueDate: true,
  completedAt: true,
  departmentId: true,
  client: { select: { id: true, name: true, clientCode: true } },
  project: { select: { id: true, name: true, projectCode: true } },
  assignee: { select: { id: true, name: true, employeeCode: true, departmentId: true } },
};

function taskRow(t, todayKey) {
  const c = W.classifyTask(t, todayKey);
  return {
    id: t.id,
    taskCode: t.taskCode,
    title: t.title,
    status: t.status,
    priority: t.priority,
    dueDate: W.dateKey(t.dueDate),
    completedAt: t.completedAt,
    overdue: c.overdue,
    client: t.client,
    project: t.project,
    assignee: t.assignee ? { id: t.assignee.id, name: t.assignee.name, employeeCode: t.assignee.employeeCode } : null,
  };
}

function applyTaskFilters(where, f) {
  const and = [where];
  if (f.status) and.push({ status: f.status });
  if (f.projectId) and.push({ projectId: f.projectId });
  if (f.clientId) and.push({ clientId: f.clientId });
  return { AND: and };
}

const sortTasks = (a, b) => (W.dateKey(a.dueDate) || '9999').localeCompare(W.dateKey(b.dueDate) || '9999') || a.id - b.id;

function countCompletedInMonth(tasks, r) {
  return tasks.filter((t) => t.completedAt && t.completedAt >= r.instantStart && t.completedAt < r.instantEnd).length;
}

function groupCount(items, keyFn) {
  const out = {};
  for (const i of items) {
    const k = keyFn(i);
    out[k] = (out[k] || 0) + 1;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Employee
// ---------------------------------------------------------------------------

async function employeeReport(q) {
  const r = monthRange(q.month);
  const todayKey = today();

  const employee = await prisma.user.findUnique({
    where: { id: q.employeeId },
    select: {
      id: true, name: true, employeeCode: true, designation: true, status: true, joiningDate: true,
      department: { select: { id: true, name: true } }, role: { select: { name: true } },
    },
  });
  if (!employee) throw ApiError.notFound('Employee not found');

  const taskWhere = applyTaskFilters({ AND: [{ assigneeId: employee.id }, tasksInMonth(r)] }, q);

  const [tasks, completedInMonth, contentRows, revisions, memberships, attendanceMonth] = await Promise.all([
    prisma.task.findMany({ where: taskWhere, select: TASK_SELECT }),
    prisma.task.count({ where: { assigneeId: employee.id, completedAt: { gte: r.instantStart, lt: r.instantEnd } } }),
    prisma.content.findMany({
      where: {
        contentDate: { gte: r.dateStart, lt: r.dateEnd },
        OR: [{ designerId: employee.id }, { assignedToId: employee.id }],
        ...(q.clientId ? { clientId: q.clientId } : {}),
      },
      select: {
        contentTopic: true, platform: true, contentType: true, status: true, approvalStatus: true, contentDate: true,
        revisionCount: true, designerId: true, assignedToId: true, client: { select: { id: true, name: true, clientCode: true } },
      },
      orderBy: { contentDate: 'asc' },
    }),
    prisma.revision.findMany({
      where: { assignedToId: employee.id, createdAt: { gte: r.instantStart, lt: r.instantEnd } },
      select: {
        revisionNumber: true, kind: true, feedback: true, status: true, createdAt: true, completionDate: true,
        content: { select: { contentTopic: true, client: { select: { name: true } } } },
      },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.projectMember.findMany({
      where: { userId: employee.id, project: { status: { in: W.ACTIVE_PROJECT } } },
      select: { project: { select: { id: true, name: true, projectCode: true, status: true, client: { select: { name: true } } } } },
    }),
    attendance.userMonth(employee.id, r.month),
  ]);

  const taskRows = tasks.sort(sortTasks).map((t) => taskRow(t, todayKey));

  // Clients: from tasks and content in the month.
  const clients = new Map();
  const bump = (c, field) => {
    if (!c) return;
    if (!clients.has(c.id)) clients.set(c.id, { id: c.id, name: c.name, clientCode: c.clientCode, tasks: 0, content: 0 });
    clients.get(c.id)[field] += 1;
  };
  tasks.forEach((t) => bump(t.client, 'tasks'));
  contentRows.forEach((c) => bump(c.client, 'content'));

  // Projects: from tasks in the month, plus active projects the employee is a member of.
  const projects = new Map();
  tasks.forEach((t) => {
    if (!t.project) return;
    if (!projects.has(t.project.id)) projects.set(t.project.id, { ...t.project, client: t.client?.name ?? null, tasksInMonth: 0, member: false });
    projects.get(t.project.id).tasksInMonth += 1;
  });
  memberships.forEach(({ project: p }) => {
    if (!projects.has(p.id)) projects.set(p.id, { id: p.id, name: p.name, projectCode: p.projectCode, client: p.client?.name ?? null, tasksInMonth: 0 });
    Object.assign(projects.get(p.id), { member: true, status: p.status });
  });

  const days = attendanceMonth.days.filter((d) => d.sessionCount > 0).reverse();

  return {
    type: 'employee',
    period: { month: r.month, label: r.label },
    filters: pickFilters(q),
    subject: {
      id: employee.id, name: employee.name, employeeCode: employee.employeeCode, designation: employee.designation,
      department: employee.department?.name ?? null, role: employee.role.name, status: employee.status,
    },
    summary: {
      tasks: { ...W.summariseTasks(tasks, todayKey), completedInMonth },
      attendance: {
        workingDays: attendanceMonth.summary.presentDays,
        workingMinutes: attendanceMonth.summary.totalMinutes,
        averageMinutesPerDay: attendanceMonth.summary.averageMinutesPerDay,
        absentDays: attendanceMonth.summary.absentDays,
        missedLogouts: attendanceMonth.summary.missedLogouts,
      },
      clients: clients.size,
      projects: projects.size,
      content: contentRows.length,
      contentByStatus: groupCount(contentRows, (c) => c.status),
      revisions: revisions.length,
      openRevisions: revisions.filter((x) => x.status !== 'completed').length,
    },
    tasks: taskRows,
    attendance: days.map((d) => ({
      date: d.date, status: d.status, firstLoginAt: d.firstLoginAt, lastLogoutAt: d.lastLogoutAt,
      workedMinutes: d.workedMinutes, sessions: d.sessionCount, missedLogouts: d.missedLogouts,
    })),
    clients: [...clients.values()].sort((a, b) => b.tasks + b.content - (a.tasks + a.content) || a.name.localeCompare(b.name)),
    projects: [...projects.values()].sort((a, b) => b.tasksInMonth - a.tasksInMonth || a.name.localeCompare(b.name)),
    content: contentRows.map((c) => ({
      topic: c.contentTopic, client: c.client?.name ?? null, platform: c.platform, contentType: c.contentType,
      contentDate: W.dateKey(c.contentDate), status: c.status, approvalStatus: c.approvalStatus, revisionCount: c.revisionCount,
      role: [c.assignedToId === employee.id && 'SMM owner', c.designerId === employee.id && 'Production'].filter(Boolean).join(' & '),
    })),
    revisions: revisions.map((x) => ({
      revisionNumber: x.revisionNumber, kind: x.kind, content: x.content?.contentTopic ?? null, client: x.content?.client?.name ?? null,
      feedback: x.feedback, status: x.status, createdAt: x.createdAt, completionDate: x.completionDate,
    })),
  };
}

// ---------------------------------------------------------------------------
// Client
// ---------------------------------------------------------------------------

async function clientReport(q) {
  const r = monthRange(q.month);
  const todayKey = today();

  const client = await prisma.client.findUnique({
    where: { id: q.clientId },
    select: { id: true, name: true, clientCode: true, status: true, contactPerson: true, startDate: true },
  });
  if (!client) throw ApiError.notFound('Client not found');

  const taskWhere = applyTaskFilters({ AND: [{ clientId: client.id }, tasksInMonth(r)] }, { ...q, clientId: undefined });

  const [projects, tasks, completedInMonth, contentRows, revisions, communications, members] = await Promise.all([
    prisma.project.findMany({
      where: { clientId: client.id, ...(q.projectId ? { id: q.projectId } : {}) },
      select: {
        id: true, projectCode: true, name: true, status: true, priority: true, startDate: true, endDate: true, completedAt: true, createdAt: true,
        department: { select: { name: true } },
      },
      orderBy: [{ status: 'asc' }, { name: 'asc' }],
    }),
    prisma.task.findMany({ where: taskWhere, select: TASK_SELECT }),
    prisma.task.count({ where: { clientId: client.id, completedAt: { gte: r.instantStart, lt: r.instantEnd } } }),
    prisma.content.findMany({
      where: { clientId: client.id, contentDate: { gte: r.dateStart, lt: r.dateEnd } },
      select: {
        contentTopic: true, platform: true, contentType: true, status: true, approvalStatus: true, contentDate: true,
        publishedDate: true, revisionCount: true, assignedTo: { select: { id: true, name: true } }, designer: { select: { id: true, name: true } },
      },
      orderBy: { contentDate: 'asc' },
    }),
    prisma.revision.findMany({
      where: { content: { clientId: client.id }, createdAt: { gte: r.instantStart, lt: r.instantEnd } },
      select: {
        revisionNumber: true, kind: true, feedback: true, status: true, createdAt: true,
        content: { select: { contentTopic: true } }, assignedTo: { select: { name: true } }, submittedBy: { select: { name: true } },
      },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.communication.findMany({
      where: { clientId: client.id, commDate: { gte: r.dateStart, lt: r.dateEnd }, ...(q.projectId ? { projectId: q.projectId } : {}) },
      select: {
        commType: true, commDate: true, commTime: true, message: true, notes: true, followUpDate: true,
        addedBy: { select: { name: true } }, project: { select: { name: true } }, content: { select: { contentTopic: true } },
      },
      orderBy: [{ commDate: 'asc' }, { commTime: 'asc' }],
    }),
    prisma.projectMember.findMany({
      where: { project: { clientId: client.id, status: { in: W.ACTIVE_PROJECT } } },
      select: { user: { select: { id: true, name: true, employeeCode: true, designation: true } }, project: { select: { name: true } } },
    }),
  ]);

  // Team: anyone with a task, content role, or active project membership for this client in the month.
  const team = new Map();
  const addTeam = (u, role, count = true) => {
    if (!u) return;
    if (!team.has(u.id)) team.set(u.id, { id: u.id, name: u.name, employeeCode: u.employeeCode ?? null, roles: new Set(), tasks: 0, content: 0 });
    const row = team.get(u.id);
    row.roles.add(role);
    if (count === 'task') row.tasks += 1;
    if (count === 'content') row.content += 1;
  };
  tasks.forEach((t) => addTeam(t.assignee, 'Tasks', 'task'));
  contentRows.forEach((c) => {
    addTeam(c.assignedTo, 'SMM owner', 'content');
    addTeam(c.designer, 'Production', 'content');
  });
  members.forEach((m) => addTeam(m.user, 'Project member', false));

  const projectTaskCounts = groupCount(tasks.filter((t) => t.project), (t) => t.project.id);

  return {
    type: 'client',
    period: { month: r.month, label: r.label },
    filters: pickFilters(q),
    subject: { ...client, startDate: W.dateKey(client.startDate) },
    summary: {
      projects: {
        total: projects.length,
        active: projects.filter((p) => W.ACTIVE_PROJECT.includes(p.status)).length,
        completed: projects.filter((p) => p.status === 'completed').length,
      },
      tasks: { ...W.summariseTasks(tasks, todayKey), completedInMonth },
      content: {
        total: contentRows.length,
        approved: contentRows.filter((c) => W.APPROVED_CONTENT.includes(c.status)).length,
        published: contentRows.filter((c) => c.status === 'published').length,
        awaitingApproval: contentRows.filter((c) => W.AWAITING_APPROVAL_CONTENT.includes(c.status)).length,
        byStatus: groupCount(contentRows, (c) => c.status),
      },
      revisions: revisions.length,
      team: team.size,
      communications: {
        total: communications.length,
        byType: groupCount(communications, (c) => c.commType),
      },
    },
    projects: projects.map((p) => ({
      ...p, department: p.department?.name ?? null, startDate: W.dateKey(p.startDate), endDate: W.dateKey(p.endDate),
      tasksInMonth: projectTaskCounts[p.id] || 0,
    })),
    tasks: tasks.sort(sortTasks).map((t) => taskRow(t, todayKey)),
    content: contentRows.map((c) => ({
      topic: c.contentTopic, platform: c.platform, contentType: c.contentType, contentDate: W.dateKey(c.contentDate),
      status: c.status, approvalStatus: c.approvalStatus, publishedDate: W.dateKey(c.publishedDate), revisionCount: c.revisionCount,
      smmOwner: c.assignedTo?.name ?? null, designer: c.designer?.name ?? null,
    })),
    revisions: revisions.map((x) => ({
      revisionNumber: x.revisionNumber, kind: x.kind, content: x.content?.contentTopic ?? null, feedback: x.feedback,
      status: x.status, createdAt: x.createdAt, recordedBy: x.submittedBy?.name ?? null, assignedTo: x.assignedTo?.name ?? null,
    })),
    team: [...team.values()]
      .map((t) => ({ ...t, roles: [...t.roles].join(', ') }))
      .sort((a, b) => b.tasks + b.content - (a.tasks + a.content) || a.name.localeCompare(b.name)),
    communications: communications.map((c) => ({
      commType: c.commType, commDate: W.dateKey(c.commDate), commTime: c.commTime ? c.commTime.toISOString().slice(11, 16) : null,
      message: c.message, notes: c.notes, followUpDate: W.dateKey(c.followUpDate), addedBy: c.addedBy?.name ?? null,
      project: c.project?.name ?? null, content: c.content?.contentTopic ?? null,
    })),
  };
}

// ---------------------------------------------------------------------------
// Department
// ---------------------------------------------------------------------------

async function departmentReport(q) {
  const r = monthRange(q.month);
  const todayKey = today();

  const department = await prisma.department.findUnique({ where: { id: q.departmentId }, select: { id: true, name: true, description: true } });
  if (!department) throw ApiError.notFound('Department not found');

  // A task belongs to the department by its own department, or its assignee's when it has none.
  const inDepartment = { OR: [{ departmentId: department.id }, { departmentId: null, assignee: { departmentId: department.id } }] };
  const taskWhere = applyTaskFilters({ AND: [inDepartment, tasksInMonth(r)] }, q);

  const [tasks, completedInMonth, employees] = await Promise.all([
    prisma.task.findMany({ where: taskWhere, select: TASK_SELECT }),
    prisma.task.count({ where: { AND: [inDepartment, { completedAt: { gte: r.instantStart, lt: r.instantEnd } }] } }),
    prisma.user.findMany({
      where: { departmentId: department.id },
      select: { id: true, name: true, employeeCode: true, designation: true, status: true },
      orderBy: { name: 'asc' },
    }),
  ]);

  // Employee workload: every department member (active, or inactive with tasks
  // this month) plus anyone outside the department who holds department tasks.
  const byEmployee = new Map();
  const empRow = (u, inDept) => ({ id: u.id, name: u.name, employeeCode: u.employeeCode ?? null, designation: u.designation ?? null, status: u.status ?? null, inDepartment: inDept, tasks: [] });
  employees.forEach((u) => byEmployee.set(u.id, empRow(u, true)));
  const unassigned = [];
  tasks.forEach((t) => {
    if (!t.assignee) { unassigned.push(t); return; }
    if (!byEmployee.has(t.assignee.id)) byEmployee.set(t.assignee.id, empRow(t.assignee, false));
    byEmployee.get(t.assignee.id).tasks.push(t);
  });
  const employeeWorkload = [...byEmployee.values()]
    .filter((e) => e.status === 'active' || e.tasks.length > 0 || !e.inDepartment)
    .map(({ tasks: list, ...e }) => ({ ...e, ...W.summariseTasks(list, todayKey) }))
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));

  const byClient = new Map();
  tasks.forEach((t) => {
    const key = t.client ? t.client.id : 'none';
    if (!byClient.has(key)) byClient.set(key, { id: t.client?.id ?? null, name: t.client?.name ?? 'No client', clientCode: t.client?.clientCode ?? null, tasks: [] });
    byClient.get(key).tasks.push(t);
  });
  const clientWorkload = [...byClient.values()]
    .map(({ tasks: list, ...c }) => ({ ...c, ...W.summariseTasks(list, todayKey) }))
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));

  return {
    type: 'department',
    period: { month: r.month, label: r.label },
    filters: pickFilters(q),
    subject: department,
    summary: {
      tasks: { ...W.summariseTasks(tasks, todayKey), completedInMonth },
      employees: employees.filter((e) => e.status === 'active').length,
      clients: clientWorkload.filter((c) => c.id !== null).length,
      unassignedTasks: unassigned.length,
    },
    employeeWorkload,
    clientWorkload,
    tasks: tasks.sort(sortTasks).map((t) => taskRow(t, todayKey)),
  };
}

function pickFilters(q) {
  return Object.fromEntries(Object.entries({ status: q.status, projectId: q.projectId, clientId: q.clientId }).filter(([, v]) => v));
}

async function options() {
  const [employees, clients, departments, projects] = await Promise.all([
    prisma.user.findMany({ select: { id: true, name: true, employeeCode: true, status: true, departmentId: true }, orderBy: { name: 'asc' } }),
    prisma.client.findMany({ select: { id: true, name: true, clientCode: true, status: true }, orderBy: { name: 'asc' } }),
    prisma.department.findMany({ select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    prisma.project.findMany({ select: { id: true, name: true, projectCode: true, clientId: true }, orderBy: { name: 'asc' } }),
  ]);
  return { employees, clients, departments, projects };
}

module.exports = { employeeReport, clientReport, departmentReport, options, monthRange };
