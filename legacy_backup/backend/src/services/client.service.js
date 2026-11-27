const { prisma } = require('../config/database');
const ApiError = require('../utils/ApiError');
const activity = require('./activity.service');
const { nextCode } = require('../utils/codes');
const { isAdmin } = require('../utils/access');
const { parsePaging, buildPagination, buildOrderBy } = require('../utils/pagination');
const { clientScope, projectScope, taskScope, withScope } = require('../utils/scopes');
const { startOfTodayUtc } = require('../utils/dates');

const CLIENT_SELECT = {
  id: true,
  clientCode: true,
  name: true,
  contactPerson: true,
  phone: true,
  email: true,
  address: true,
  status: true,
  startDate: true,
  notes: true,
  createdAt: true,
  updatedAt: true,
};

const SORTABLE = ['name', 'clientCode', 'status', 'startDate', 'createdAt'];

async function list(query, actor) {
  const paging = parsePaging(query);
  const where = withScope(clientScope(actor), buildFilter(query));

  const [total, rows] = await prisma.$transaction([
    prisma.client.count({ where }),
    prisma.client.findMany({
      where,
      select: {
        ...CLIENT_SELECT,
        _count: { select: { projects: true, tasks: true } },
      },
      orderBy: buildOrderBy(query, SORTABLE, 'name'),
      skip: paging.skip,
      take: paging.take,
    }),
  ]);

  const clients = rows.map(({ _count, ...c }) => ({
    ...c,
    projectCount: _count.projects,
    taskCount: _count.tasks,
  }));

  return { clients, pagination: buildPagination(paging, total, clients.length) };
}

function buildFilter({ search, status }) {
  const where = {};
  if (search) {
    where.OR = [
      { name: { contains: search } },
      { clientCode: { contains: search } },
      { contactPerson: { contains: search } },
      { email: { contains: search } },
      { phone: { contains: search } },
    ];
  }
  if (status) where.status = status;
  return where;
}

/** Scoped lookup: out-of-scope and non-existent both surface as 404. */
async function findVisible(id, actor, select = CLIENT_SELECT) {
  const client = await prisma.client.findFirst({
    where: withScope(clientScope(actor), { id }),
    select,
  });
  if (!client) throw ApiError.notFound('Client not found');
  return client;
}

async function getById(id, actor) {
  return findVisible(id, actor);
}

/**
 * Client 360° — one call that assembles everything the detail page shows.
 * Nested lists are re-scoped for employees, so a client they can see through
 * one project does not expose the client's other projects and tasks.
 */
async function get360(id, actor) {
  const client = await findVisible(id, actor);

  const projectWhere = withScope(projectScope(actor), { clientId: id });
  const taskWhere = withScope(taskScope(actor), { clientId: id });
  const today = startOfTodayUtc();

  const [projects, tasks, taskStatusCounts, overdueTasks, communications, projectIds] =
    await Promise.all([
      prisma.project.findMany({
        where: projectWhere,
        select: {
          id: true,
          projectCode: true,
          name: true,
          status: true,
          priority: true,
          startDate: true,
          endDate: true,
          department: { select: { id: true, name: true } },
          _count: { select: { tasks: true, members: true } },
        },
        orderBy: [{ status: 'asc' }, { endDate: 'asc' }],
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
          assignee: { select: { id: true, name: true } },
          project: { select: { id: true, name: true } },
        },
        orderBy: [{ dueDate: 'asc' }, { createdAt: 'desc' }],
        take: 15,
      }),
      prisma.task.groupBy({ by: ['status'], where: taskWhere, _count: { _all: true } }),
      prisma.task.count({
        where: withScope(taskWhere, {
          dueDate: { lt: today },
          status: { notIn: ['completed', 'cancelled'] },
        }),
      }),
      // Communication logging is a later phase; the section is wired now so it
      // fills in without touching this page again.
      prisma.communication.findMany({
        where: { clientId: id },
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
      prisma.project.findMany({ where: projectWhere, select: { id: true } }),
    ]);

  const byStatus = Object.fromEntries(taskStatusCounts.map((r) => [r.status, r._count._all]));
  const totalTasks = taskStatusCounts.reduce((sum, r) => sum + r._count._all, 0);

  const activityLog = isAdmin(actor)
    ? await activity.listFor([
        { type: 'client', ids: [id] },
        { type: 'project', ids: projectIds.map((p) => p.id) },
      ])
    : [];

  return {
    client,
    summary: {
      projectCount: projects.length,
      activeProjectCount: projects.filter((p) =>
        ['not_started', 'in_progress', 'pending_approval', 'revision_required'].includes(p.status)
      ).length,
      taskCount: totalTasks,
      openTaskCount: totalTasks - (byStatus.completed || 0) - (byStatus.cancelled || 0),
      completedTaskCount: byStatus.completed || 0,
      overdueTaskCount: overdueTasks,
      tasksByStatus: byStatus,
    },
    projects: projects.map(({ _count, ...p }) => ({
      ...p,
      taskCount: _count.tasks,
      memberCount: _count.members,
    })),
    recentTasks: tasks,
    communications,
    activity: activityLog,
  };
}

async function create(data, actor) {
  if (data.clientCode) await assertCodeAvailable(data.clientCode);
  const clientCode = data.clientCode || (await nextCode(prisma.client, 'clientCode', 'CL', 3));

  return prisma.$transaction(async (tx) => {
    const client = await tx.client.create({
      data: { ...pickFields(data), clientCode, status: data.status || 'active' },
      select: CLIENT_SELECT,
    });

    await activity.log(tx, {
      userId: actor.id,
      action: 'CREATE_CLIENT',
      entityType: 'client',
      entityId: client.id,
      description: `Created client "${client.name}"`,
    });

    return client;
  });
}

async function update(id, data, actor) {
  const existing = await findVisible(id, actor);
  if (data.clientCode && data.clientCode !== existing.clientCode) {
    await assertCodeAvailable(data.clientCode, id);
  }

  const patch = pickFields(data);
  if (data.clientCode !== undefined) patch.clientCode = data.clientCode;
  if (data.status !== undefined) patch.status = data.status;

  if (Object.keys(patch).length === 0) return existing;

  return prisma.$transaction(async (tx) => {
    const client = await tx.client.update({ where: { id }, data: patch, select: CLIENT_SELECT });

    const statusChanged = data.status !== undefined && data.status !== existing.status;
    await activity.log(tx, {
      userId: actor.id,
      action: statusChanged ? 'CLIENT_STATUS_CHANGE' : 'UPDATE_CLIENT',
      entityType: 'client',
      entityId: id,
      description: statusChanged
        ? `Status of "${client.name}" changed from ${existing.status} to ${client.status}`
        : `Updated client "${client.name}"`,
    });

    return client;
  });
}

async function setStatus(id, status, actor) {
  return update(id, { status }, actor);
}

/**
 * Hard delete, allowed only for a client with no projects and no tasks.
 *
 * Projects are FK-restricted, and tasks would silently lose their client
 * (SET NULL) — both are real work history. The error points the admin to
 * status "inactive", which is the normal way to retire a client.
 */
async function remove(id, actor) {
  const existing = await findVisible(id, actor, {
    ...CLIENT_SELECT,
    _count: { select: { projects: true, tasks: true } },
  });

  const { projects, tasks } = existing._count;
  if (projects > 0 || tasks > 0) {
    const parts = [];
    if (projects) parts.push(`${projects} project${projects === 1 ? '' : 's'}`);
    if (tasks) parts.push(`${tasks} task${tasks === 1 ? '' : 's'}`);
    throw ApiError.conflict(
      `Cannot delete "${existing.name}": it still has ${parts.join(' and ')}. ` +
        'Delete or move those first, or set the client to Inactive instead.',
      'CLIENT_HAS_WORK'
    );
  }

  await prisma.$transaction(async (tx) => {
    await tx.client.delete({ where: { id } });
    await activity.log(tx, {
      userId: actor.id,
      action: 'DELETE_CLIENT',
      entityType: 'client',
      entityId: id,
      description: `Deleted client "${existing.name}"`,
    });
  });

  return { id };
}

function pickFields(data) {
  const out = {};
  for (const f of ['name', 'contactPerson', 'phone', 'email', 'address', 'startDate', 'notes']) {
    if (data[f] !== undefined) out[f] = data[f];
  }
  return out;
}

async function assertCodeAvailable(clientCode, exceptId = null) {
  const found = await prisma.client.findUnique({ where: { clientCode }, select: { id: true } });
  if (found && found.id !== exceptId) {
    throw ApiError.badRequest(`Client code "${clientCode}" is already taken`, 'DUPLICATE_FIELD');
  }
}

/** Minimal id/name list for dropdowns (project and task forms). */
async function options(actor) {
  return prisma.client.findMany({
    where: withScope(clientScope(actor), {}),
    select: { id: true, name: true, clientCode: true, status: true },
    orderBy: { name: 'asc' },
  });
}


module.exports = { list, getById, get360, create, update, setStatus, remove, options };
