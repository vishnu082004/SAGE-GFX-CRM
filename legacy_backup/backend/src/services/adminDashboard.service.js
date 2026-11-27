const { prisma } = require('../config/database');
const activity = require('./activity.service');
const { businessDateKey } = require('./attendance.service');
const W = require('../utils/workDefinitions');

/**
 * Admin dashboard — every figure is a live query; see utils/workDefinitions.js
 * for what each term means.
 *
 * "This month" is the current calendar month in the business timezone.
 */

const DAY = 86400000;
const LIST_LIMIT = 20;
const fromKey = (k) => new Date(`${k}T00:00:00.000Z`);
const addDays = (k, n) => new Date(fromKey(k).getTime() + n * DAY).toISOString().slice(0, 10);

const TASK_LIST_SELECT = {
  id: true,
  taskCode: true,
  title: true,
  status: true,
  priority: true,
  dueDate: true,
  dueTime: true,
  updatedAt: true,
  client: { select: { id: true, name: true } },
  project: { select: { id: true, name: true } },
  assignee: { select: { id: true, name: true } },
  createdBy: { select: { id: true, name: true } },
};

async function build({ today = businessDateKey() } = {}) {
  const todayDate = fromKey(today);
  const monthStart = fromKey(`${today.slice(0, 7)}-01`);
  const weekAhead = fromKey(addDays(today, 7));
  const fortnightAhead = fromKey(addDays(today, 14));
  const openWhere = { status: { notIn: W.CLOSED_TASK } };

  const [
    totalClients, activeClients, activeProjects, completedProjects,
    totalTasks, pendingTasks, overdueTasks, dueTodayCount,
    pendingApprovalTasks, pendingApprovalContent, activeEmployees,
    todaysTasks, upcomingTasks, upcomingProjects, approvalTasks, approvalContent,
    recent, departments, activeUsers, openTasks, completedThisMonth, projectsByDept, allTaskStatusRows,
  ] = await Promise.all([
    prisma.client.count(),
    prisma.client.count({ where: { status: 'active' } }),
    prisma.project.count({ where: { status: { in: W.ACTIVE_PROJECT } } }),
    prisma.project.count({ where: { status: 'completed' } }),
    prisma.task.count(),
    prisma.task.count({ where: { status: { in: W.PENDING_TASK } } }),
    prisma.task.count({ where: { ...openWhere, dueDate: { lt: todayDate } } }),
    prisma.task.count({ where: { ...openWhere, dueDate: todayDate } }),
    prisma.task.count({ where: { status: 'pending_approval' } }),
    prisma.content.count({ where: { status: { in: W.AWAITING_APPROVAL_CONTENT } } }),
    prisma.user.count({ where: { status: 'active' } }),

    prisma.task.findMany({ where: { ...openWhere, dueDate: todayDate }, select: TASK_LIST_SELECT }),
    prisma.task.findMany({ where: { ...openWhere, dueDate: { gt: todayDate, lte: weekAhead } }, select: TASK_LIST_SELECT, orderBy: [{ dueDate: 'asc' }, { id: 'asc' }], take: LIST_LIMIT }),
    prisma.project.findMany({
      where: { status: { in: W.ACTIVE_PROJECT }, endDate: { gte: todayDate, lte: fortnightAhead } },
      select: { id: true, projectCode: true, name: true, status: true, priority: true, endDate: true, client: { select: { id: true, name: true } } },
      orderBy: [{ endDate: 'asc' }, { id: 'asc' }],
      take: LIST_LIMIT,
    }),
    prisma.task.findMany({ where: { status: 'pending_approval' }, select: TASK_LIST_SELECT, orderBy: { updatedAt: 'asc' }, take: LIST_LIMIT }),
    prisma.content.findMany({
      where: { status: { in: W.AWAITING_APPROVAL_CONTENT } },
      // No sheet id and no internal id: content is shown by topic and opened from the calendar.
      select: {
        contentTopic: true, platform: true, status: true, contentDate: true, finalDeadline: true, updatedAt: true,
        client: { select: { id: true, name: true } },
        assignedTo: { select: { id: true, name: true } },
        designer: { select: { id: true, name: true } },
      },
      orderBy: { updatedAt: 'asc' },
      take: LIST_LIMIT,
    }),
    activity.search({ limit: 12 }),
    prisma.department.findMany({ select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    prisma.user.findMany({
      where: { status: 'active' },
      select: { id: true, name: true, designation: true, departmentId: true, department: { select: { name: true } }, role: { select: { name: true } } },
      orderBy: { name: 'asc' },
    }),
    prisma.task.findMany({
      where: openWhere,
      select: { id: true, status: true, dueDate: true, departmentId: true, assigneeId: true, assignee: { select: { departmentId: true } } },
    }),
    prisma.task.findMany({
      where: { status: 'completed', completedAt: { gte: monthStart } },
      select: { id: true, departmentId: true, assigneeId: true, assignee: { select: { departmentId: true } } },
    }),
    prisma.project.groupBy({ by: ['departmentId'], where: { status: { in: W.ACTIVE_PROJECT } }, _count: { _all: true } }),
    prisma.task.findMany({ select: { status: true, departmentId: true, assignee: { select: { departmentId: true } } } }),
  ]);

  // --- department overview ------------------------------------------------
  const deptRow = (id, name) => ({ id, name, employees: 0, totalTasks: 0, pendingTasks: 0, completedTasks: 0, openTasks: 0, inProgress: 0, overdue: 0, dueToday: 0, completedThisMonth: 0, activeProjects: 0 });
  const deptMap = new Map(departments.map((d) => [d.id, deptRow(d.id, d.name)]));
  const unassignedDept = deptRow(null, 'No department');
  const deptOf = (id) => (id === null ? unassignedDept : deptMap.get(id) || unassignedDept);

  activeUsers.forEach((u) => { deptOf(u.departmentId).employees += 1; });
  allTaskStatusRows.forEach((task) => {
    const d = deptOf(W.taskDepartmentId(task));
    d.totalTasks += 1;
    if (W.PENDING_TASK.includes(task.status)) d.pendingTasks += 1;
    if (task.status === 'completed') d.completedTasks += 1;
  });
  openTasks.forEach((t) => {
    const d = deptOf(W.taskDepartmentId(t));
    const c = W.classifyTask(t, today);
    d.openTasks += 1;
    if (c.inProgress) d.inProgress += 1;
    if (c.overdue) d.overdue += 1;
    if (c.dueToday) d.dueToday += 1;
  });
  completedThisMonth.forEach((t) => { deptOf(W.taskDepartmentId(t)).completedThisMonth += 1; });
  projectsByDept.forEach((p) => { deptOf(p.departmentId).activeProjects += p._count._all; });

  const departmentOverview = [...deptMap.values(), unassignedDept]
    .filter((d) => d.id !== null || d.employees || d.openTasks || d.completedThisMonth || d.activeProjects);

  // --- employee workload ----------------------------------------------------
  const load = new Map(activeUsers.map((u) => [u.id, {
    id: u.id, name: u.name, designation: u.designation, department: u.department?.name ?? null, role: u.role.name,
    open: 0, pending: 0, inProgress: 0, overdue: 0, dueToday: 0, completedThisMonth: 0,
  }]));
  let unassignedOpen = 0;
  openTasks.forEach((t) => {
    if (!t.assigneeId) { unassignedOpen += 1; return; }
    const row = load.get(t.assigneeId);
    if (!row) return; // assigned to an inactive user
    const c = W.classifyTask(t, today);
    row.open += 1;
    if (c.pending) row.pending += 1;
    if (c.inProgress) row.inProgress += 1;
    if (c.overdue) row.overdue += 1;
    if (c.dueToday) row.dueToday += 1;
  });
  completedThisMonth.forEach((t) => { const row = load.get(t.assigneeId); if (row) row.completedThisMonth += 1; });
  const employeeWorkload = [...load.values()].sort((a, b) => b.open - a.open || b.overdue - a.overdue || a.name.localeCompare(b.name));

  const tasksWithOpenOnInactive = openTasks.filter((t) => t.assigneeId && !load.has(t.assigneeId)).length;

  return {
    today,
    generatedAt: new Date().toISOString(),
    kpis: {
      totalClients,
      activeClients,
      activeProjects,
      totalTasks,
      pendingTasks,
      overdueTasks,
      tasksDueToday: dueTodayCount,
      pendingApprovals: pendingApprovalTasks + pendingApprovalContent,
      pendingApprovalTasks,
      pendingApprovalContent,
      activeEmployees,
      completedProjects,
    },
    todaysTasks: { count: todaysTasks.length, tasks: todaysTasks.sort(W.byPriorityThenDue).slice(0, LIST_LIMIT) },
    upcomingDeadlines: { days: 7, tasks: upcomingTasks, projectDays: 14, projects: upcomingProjects },
    pendingApprovals: {
      tasks: approvalTasks,
      content: approvalContent.map(({ contentTopic, ...c }) => ({ ...c, topic: contentTopic })),
    },
    recentActivity: recent.logs,
    departmentOverview,
    employeeWorkload,
    unassignedOpenTasks: unassignedOpen,
    openTasksOnInactiveEmployees: tasksWithOpenOnInactive,
  };
}

module.exports = { build };
