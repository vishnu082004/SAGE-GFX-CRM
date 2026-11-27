const { prisma } = require('../config/database');
const ApiError = require('../utils/ApiError');
const activity = require('./activity.service');
const { nextCode } = require('../utils/codes');
const { isAdmin } = require('../utils/access');
const { parsePaging, buildPagination, buildOrderBy } = require('../utils/pagination');
const { projectScope, taskScope, withScope } = require('../utils/scopes');
const { startOfTodayUtc, addDaysUtc, daysFromToday } = require('../utils/dates');

const OPEN_STATUSES = ['not_started', 'in_progress', 'pending_approval', 'revision_required', 'on_hold'];

const PROJECT_SELECT = {
  id: true,
  projectCode: true,
  name: true,
  startDate: true,
  endDate: true,
  priority: true,
  status: true,
  description: true,
  notes: true,
  createdAt: true,
  updatedAt: true,
  completedAt: true,
  client: { select: { id: true, name: true, clientCode: true, status: true } },
  department: { select: { id: true, name: true } },
  createdBy: { select: { id: true, name: true } },
};

const MEMBER_SELECT = {
  id: true,
  roleInProject: true,
  assignedAt: true,
  user: {
    select: {
      id: true,
      name: true,
      designation: true,
      status: true,
      department: { select: { id: true, name: true } },
    },
  },
};

const SORTABLE = ['name', 'projectCode', 'status', 'priority', 'startDate', 'endDate', 'createdAt'];

async function list(query, actor) {
  const paging = parsePaging(query);
  const where = withScope(projectScope(actor), buildFilter(query));

  const [total, rows] = await prisma.$transaction([
    prisma.project.count({ where }),
    prisma.project.findMany({
      where,
      select: {
        ...PROJECT_SELECT,
        description: false,
        notes: false,
        _count: { select: { tasks: true, members: true } },
      },
      orderBy: buildOrderBy(query, SORTABLE, 'createdAt'),
      skip: paging.skip,
      take: paging.take,
    }),
  ]);

  // Completed-task counts for the page's progress bars, in one grouped query
  // rather than one per row.
  const ids = rows.map((r) => r.id);
  const done = ids.length
    ? await prisma.task.groupBy({
        by: ['projectId'],
        where: { projectId: { in: ids }, status: 'completed' },
        _count: { _all: true },
      })
    : [];
  const doneById = Object.fromEntries(done.map((d) => [d.projectId, d._count._all]));

  const projects = rows.map(({ _count, ...p }) => ({
    ...p,
    taskCount: _count.tasks,
    memberCount: _count.members,
    completedTaskCount: doneById[p.id] || 0,
    isOverdue: isOverdue(p),
  }));

  return { projects, pagination: buildPagination(paging, total, projects.length) };
}

function buildFilter({ search, status, priority, clientId, departmentId, memberId, overdue }) {
  const where = {};
  if (search) {
    where.OR = [
      { name: { contains: search } },
      { projectCode: { contains: search } },
      { client: { name: { contains: search } } },
    ];
  }
  if (status) where.status = status;
  if (priority) where.priority = priority;
  if (clientId) where.clientId = clientId;
  if (departmentId) where.departmentId = departmentId;
  if (memberId) where.members = { some: { userId: memberId } };
  if (overdue) {
    where.endDate = { lt: startOfTodayUtc() };
    where.status = { in: OPEN_STATUSES };
  }
  return where;
}

function isOverdue(project) {
  return (
    !!project.endDate &&
    OPEN_STATUSES.includes(project.status) &&
    new Date(project.endDate) < startOfTodayUtc()
  );
}

async function findVisible(id, actor, select = PROJECT_SELECT) {
  const project = await prisma.project.findFirst({
    where: withScope(projectScope(actor), { id }),
    select,
  });
  if (!project) throw ApiError.notFound('Project not found');
  return project;
}

async function getById(id, actor) {
  return findVisible(id, actor);
}

/**
 * Project detail: client, team, tasks, content, deadlines, progress,
 * communications and activity in one payload.
 */
async function getDetail(id, actor) {
  const project = await findVisible(id, actor);
  const taskWhere = withScope(taskScope(actor), { projectId: id });
  const today = startOfTodayUtc();

  const [members, tasks, statusCounts, communications] = await Promise.all([
    prisma.projectMember.findMany({
      where: { projectId: id },
      select: MEMBER_SELECT,
      orderBy: { assignedAt: 'asc' },
    }),
    prisma.task.findMany({
      where: taskWhere,
      select: {
        id: true,
        taskCode: true,
        title: true,
        status: true,
        priority: true,
        dueDate: true,
        completedAt: true,
        assignee: { select: { id: true, name: true } },
        content: { select: { id: true, contentTopic: true, contentType: true, status: true, finalDeadline: true } },
      },
      orderBy: [{ dueDate: 'asc' }, { createdAt: 'asc' }],
    }),
    // Progress always counts every task in the project, not just the ones this
    // viewer can open — otherwise a team member would see a misleading figure.
    prisma.task.groupBy({ by: ['status'], where: { projectId: id }, _count: { _all: true } }),
    prisma.communication.findMany({
      where: { projectId: id },
      select: {
        id: true,
        commType: true,
        message: true,
        commDate: true,
        followUpDate: true,
        addedBy: { select: { id: true, name: true } },
      },
      orderBy: { commDate: 'desc' },
      take: 10,
    }),
  ]);

  const byStatus = Object.fromEntries(statusCounts.map((r) => [r.status, r._count._all]));
  const total = statusCounts.reduce((s, r) => s + r._count._all, 0);
  const cancelled = byStatus.cancelled || 0;
  const completed = byStatus.completed || 0;
  const countable = total - cancelled;

  const open = (t) => !['completed', 'cancelled'].includes(t.status);
  const overdueTasks = tasks.filter((t) => open(t) && t.dueDate && new Date(t.dueDate) < today);
  const weekAhead = addDaysUtc(today, 7);
  const upcomingTasks = tasks.filter(
    (t) => open(t) && t.dueDate && new Date(t.dueDate) >= today && new Date(t.dueDate) <= weekAhead
  );

  // Content reaches a project only through its tasks (content rows are keyed by
  // client, not project), so this is the set of content items the tasks touch.
  const contentById = new Map();
  tasks.forEach((t) => t.content && contentById.set(t.content.id, t.content));

  const activityLog = isAdmin(actor)
    ? await activity.listFor([
        { type: 'project', ids: [id] },
        { type: 'task', ids: tasks.map((t) => t.id) },
      ], 25)
    : [];

  return {
    project: { ...project, isOverdue: isOverdue(project) },
    team: members,
    tasks: tasks.map(({ content, ...t }) => ({ ...t, contentId: content?.id ?? null })),
    content: [...contentById.values()],
    progress: {
      totalTasks: total,
      completedTasks: completed,
      cancelledTasks: cancelled,
      openTasks: countable - completed,
      // Cancelled work is excluded: cancelling a task should not drag a project's
      // completion percentage down.
      percent: countable > 0 ? Math.round((completed / countable) * 100) : 0,
      tasksByStatus: byStatus,
    },
    deadlines: {
      startDate: project.startDate,
      endDate: project.endDate,
      daysRemaining: daysFromToday(project.endDate),
      isOverdue: isOverdue(project),
      overdueTaskCount: overdueTasks.length,
      overdueTasks: overdueTasks.slice(0, 10),
      upcomingTasks: upcomingTasks.slice(0, 10),
    },
    communications,
    activity: activityLog,
  };
}

async function create(data, actor) {
  await assertClientExists(data.clientId);
  if (data.departmentId) await assertDepartmentExists(data.departmentId);
  assertDateOrder(data.startDate, data.endDate);
  const memberIds = uniqueIds(data.memberIds);
  await assertAssignableUsers(memberIds);

  if (data.projectCode) await assertCodeAvailable(data.projectCode);
  const projectCode = data.projectCode || (await nextCode(prisma.project, 'projectCode', 'PRJ', 3));
  const status = data.status || 'not_started';

  return prisma.$transaction(async (tx) => {
    const project = await tx.project.create({
      data: {
        ...pickFields(data),
        clientId: data.clientId,
        projectCode,
        status,
        priority: data.priority || 'medium',
        createdById: actor.id,
        completedAt: status === 'completed' ? new Date() : null,
        members: { create: memberIds.map((userId) => ({ userId })) },
      },
      select: PROJECT_SELECT,
    });

    await activity.log(tx, {
      userId: actor.id,
      action: 'CREATE_PROJECT',
      entityType: 'project',
      entityId: project.id,
      description: `Created project "${project.name}" for ${project.client.name}`,
    });

    return project;
  });
}

async function update(id, data, actor) {
  const existing = await findVisible(id, actor);

  if (data.clientId !== undefined && data.clientId !== existing.client.id) {
    await assertClientExists(data.clientId);
  }
  if (data.departmentId) await assertDepartmentExists(data.departmentId);
  if (data.projectCode && data.projectCode !== existing.projectCode) {
    await assertCodeAvailable(data.projectCode, id);
  }
  assertDateOrder(
    data.startDate !== undefined ? data.startDate : existing.startDate,
    data.endDate !== undefined ? data.endDate : existing.endDate
  );

  const patch = pickFields(data);
  for (const f of ['clientId', 'projectCode', 'priority', 'status']) {
    if (data[f] !== undefined) patch[f] = data[f];
  }

  const statusChanged = data.status !== undefined && data.status !== existing.status;
  if (statusChanged) patch.completedAt = data.status === 'completed' ? new Date() : null;

  return prisma.$transaction(async (tx) => {
    let project = existing;
    if (Object.keys(patch).length > 0) {
      project = await tx.project.update({ where: { id }, data: patch, select: PROJECT_SELECT });
    }

    // Tasks carry their own clientId (so a task can exist without a project).
    // Moving the project to another client must move its tasks with it, or the
    // client 360° pages would disagree about who the work belongs to.
    if (data.clientId !== undefined && data.clientId !== existing.client.id) {
      await tx.task.updateMany({ where: { projectId: id }, data: { clientId: data.clientId } });
    }

    if (data.memberIds !== undefined) {
      await syncMembers(tx, id, uniqueIds(data.memberIds), actor, project.name);
    }

    if (Object.keys(patch).length > 0) {
      await activity.log(tx, {
        userId: actor.id,
        action: statusChanged ? 'PROJECT_STATUS_CHANGE' : 'UPDATE_PROJECT',
        entityType: 'project',
        entityId: id,
        description: statusChanged
          ? `Status of "${project.name}" changed from ${existing.status} to ${project.status}`
          : `Updated project "${project.name}"`,
      });
    }

    return project;
  });
}

async function setMembers(id, memberIds, actor) {
  const project = await findVisible(id, actor);
  await prisma.$transaction((tx) => syncMembers(tx, id, uniqueIds(memberIds), actor, project.name));
  return prisma.projectMember.findMany({
    where: { projectId: id },
    select: MEMBER_SELECT,
    orderBy: { assignedAt: 'asc' },
  });
}

/**
 * Replaces the member set with `wantedIds`. Only additions must be active users —
 * an existing member who has since been deactivated can stay on the record so
 * their past contribution is not erased by an unrelated edit.
 */
async function syncMembers(tx, projectId, wantedIds, actor, projectName) {
  const current = await tx.projectMember.findMany({
    where: { projectId },
    select: { userId: true },
  });
  const currentIds = current.map((m) => m.userId);

  const toAdd = wantedIds.filter((uid) => !currentIds.includes(uid));
  const toRemove = currentIds.filter((uid) => !wantedIds.includes(uid));

  await assertAssignableUsers(toAdd, tx);

  if (toRemove.length) {
    await tx.projectMember.deleteMany({ where: { projectId, userId: { in: toRemove } } });
  }
  if (toAdd.length) {
    await tx.projectMember.createMany({ data: toAdd.map((userId) => ({ projectId, userId })) });
  }

  if (toAdd.length || toRemove.length) {
    await activity.log(tx, {
      userId: actor.id,
      action: 'UPDATE_PROJECT_TEAM',
      entityType: 'project',
      entityId: projectId,
      description: `Team of "${projectName}" updated: +${toAdd.length} / -${toRemove.length}`,
    });
  }
}

/**
 * Deleting a project with tasks would detach them (SET NULL) and quietly lose
 * where that work belonged, so it is refused. Members cascade; communications
 * keep their client and lose only the project link.
 */
async function remove(id, actor) {
  const existing = await findVisible(id, actor, {
    ...PROJECT_SELECT,
    _count: { select: { tasks: true } },
  });

  if (existing._count.tasks > 0) {
    const n = existing._count.tasks;
    throw ApiError.conflict(
      `Cannot delete "${existing.name}": it still has ${n} task${n === 1 ? '' : 's'}. ` +
        'Delete or move them first, or set the project to Cancelled instead.',
      'PROJECT_HAS_TASKS'
    );
  }

  await prisma.$transaction(async (tx) => {
    await tx.project.delete({ where: { id } });
    await activity.log(tx, {
      userId: actor.id,
      action: 'DELETE_PROJECT',
      entityType: 'project',
      entityId: id,
      description: `Deleted project "${existing.name}"`,
    });
  });

  return { id };
}

async function options(actor, { clientId } = {}) {
  return prisma.project.findMany({
    where: withScope(projectScope(actor), clientId ? { clientId } : {}),
    select: { id: true, name: true, projectCode: true, status: true, clientId: true },
    orderBy: { name: 'asc' },
  });
}

// --- helpers ---------------------------------------------------------------

function pickFields(data) {
  const out = {};
  for (const f of ['name', 'departmentId', 'startDate', 'endDate', 'description', 'notes']) {
    if (data[f] !== undefined) out[f] = data[f];
  }
  return out;
}

function uniqueIds(ids) {
  return [...new Set((ids || []).map(Number))];
}

function assertDateOrder(start, end) {
  if (start && end && new Date(end) < new Date(start)) {
    throw ApiError.badRequest('End date cannot be before the start date', 'INVALID_DATE_RANGE');
  }
}

async function assertClientExists(clientId) {
  const c = await prisma.client.findUnique({ where: { id: clientId }, select: { id: true } });
  if (!c) throw ApiError.badRequest('Selected client does not exist', 'INVALID_CLIENT');
}

async function assertDepartmentExists(departmentId) {
  const d = await prisma.department.findUnique({ where: { id: departmentId }, select: { id: true } });
  if (!d) throw ApiError.badRequest('Selected department does not exist', 'INVALID_DEPARTMENT');
}

async function assertAssignableUsers(ids, db = prisma) {
  if (!ids.length) return;
  const found = await db.user.findMany({
    where: { id: { in: ids } },
    select: { id: true, name: true, status: true },
  });
  const missing = ids.filter((uid) => !found.some((u) => u.id === uid));
  if (missing.length) {
    throw ApiError.badRequest(`Unknown employee id(s): ${missing.join(', ')}`, 'INVALID_MEMBER');
  }
  const inactive = found.filter((u) => u.status !== 'active');
  if (inactive.length) {
    throw ApiError.badRequest(
      `Inactive employees cannot be added: ${inactive.map((u) => u.name).join(', ')}`,
      'INACTIVE_MEMBER'
    );
  }
}

async function assertCodeAvailable(projectCode, exceptId = null) {
  const found = await prisma.project.findUnique({ where: { projectCode }, select: { id: true } });
  if (found && found.id !== exceptId) {
    throw ApiError.badRequest(`Project code "${projectCode}" is already taken`, 'DUPLICATE_FIELD');
  }
}

module.exports = { list, getById, getDetail, create, update, setMembers, remove, options, OPEN_STATUSES };
