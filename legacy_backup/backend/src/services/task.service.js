const { prisma } = require('../config/database');
const ApiError = require('../utils/ApiError');
const activity = require('./activity.service');
const notifications = require('./notification.service');
const { nextCode } = require('../utils/codes');
const { isAdmin } = require('../utils/access');
const { parsePaging, buildPagination, buildOrderBy } = require('../utils/pagination');
const { taskScope, withScope } = require('../utils/scopes');
const { startOfTodayUtc } = require('../utils/dates');

const CLOSED_STATUSES = ['completed', 'cancelled'];

/**
 * Statuses an employee may move their own task into. The rest are review or
 * management decisions: "revision_required" is set by whoever reviewed the
 * work, and "cancelled" withdraws the work altogether.
 */
const EMPLOYEE_STATUSES = ['to_do', 'in_progress', 'waiting', 'pending_approval', 'completed'];

/** Fields an employee may edit on a task assigned to them, besides status. */
const EMPLOYEE_EDITABLE = ['notes'];

const TASK_SELECT = {
  id: true,
  taskCode: true,
  title: true,
  description: true,
  notes: true,
  startDate: true,
  dueDate: true,
  dueTime: true,
  priority: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  completedAt: true,
  parentTaskId: true,
  client: { select: { id: true, name: true } },
  project: { select: { id: true, name: true, projectCode: true } },
  department: { select: { id: true, name: true } },
  assignee: { select: { id: true, name: true, designation: true } },
  createdBy: { select: { id: true, name: true } },
};

const COMMENT_SELECT = {
  id: true,
  comment: true,
  createdAt: true,
  user: { select: { id: true, name: true } },
};

const HISTORY_SELECT = {
  id: true,
  fieldName: true,
  oldValue: true,
  newValue: true,
  changedAt: true,
  changedBy: { select: { id: true, name: true } },
};

const SORTABLE = ['title', 'taskCode', 'status', 'priority', 'dueDate', 'startDate', 'createdAt', 'updatedAt'];

// --- reads -----------------------------------------------------------------

async function list(query, actor) {
  const paging = parsePaging(query);
  const where = withScope(taskScope(actor), buildFilter(query, actor));

  const [total, rows] = await prisma.$transaction([
    prisma.task.count({ where }),
    prisma.task.findMany({
      where,
      select: {
        ...TASK_SELECT,
        description: false,
        notes: false,
        _count: { select: { comments: true } },
      },
      orderBy: buildOrderBy(query, SORTABLE, 'dueDate'),
      skip: paging.skip,
      take: paging.take,
    }),
  ]);

  const tasks = rows.map(({ _count, ...t }) => ({
    ...t,
    commentCount: _count.comments,
    isOverdue: isOverdue(t),
  }));

  return { tasks, pagination: buildPagination(paging, total, tasks.length) };
}

function buildFilter(q, actor) {
  const where = {};
  if (q.search) {
    where.OR = [
      { title: { contains: q.search } },
      { taskCode: { contains: q.search } },
      { description: { contains: q.search } },
    ];
  }
  if (q.status) where.status = q.status;
  if (q.priority) where.priority = q.priority;
  if (q.clientId) where.clientId = q.clientId;
  if (q.projectId) where.projectId = q.projectId;
  if (q.departmentId) where.departmentId = q.departmentId;

  if (q.assigneeId === 'none') where.assigneeId = null;
  else if (q.assigneeId) where.assigneeId = q.assigneeId;

  if (q.mine) where.assigneeId = actor.id;

  const due = {};
  if (q.dueFrom) due.gte = q.dueFrom;
  if (q.dueTo) due.lte = q.dueTo;
  if (Object.keys(due).length) where.dueDate = due;

  if (q.overdue) {
    where.dueDate = { ...(where.dueDate || {}), lt: startOfTodayUtc() };
    // An explicit status filter wins; otherwise overdue means "still open".
    if (!q.status) where.status = { notIn: CLOSED_STATUSES };
  }

  return where;
}

function isOverdue(task) {
  return (
    !!task.dueDate &&
    !CLOSED_STATUSES.includes(task.status) &&
    new Date(task.dueDate) < startOfTodayUtc()
  );
}

async function findVisible(id, actor, select = TASK_SELECT) {
  const task = await prisma.task.findFirst({ where: withScope(taskScope(actor), { id }), select });
  if (!task) throw ApiError.notFound('Task not found');
  return task;
}

async function getDetail(id, actor) {
  const task = await findVisible(id, actor, {
    ...TASK_SELECT,
    parentTask: { select: { id: true, title: true, taskCode: true } },
    subtasks: {
      select: { id: true, title: true, taskCode: true, status: true, assignee: { select: { id: true, name: true } } },
    },
    content: { select: { id: true, contentTopic: true, contentType: true, status: true } },
  });

  const [comments, history] = await Promise.all([
    prisma.taskComment.findMany({ where: { taskId: id }, select: COMMENT_SELECT, orderBy: { createdAt: 'asc' } }),
    prisma.taskHistory.findMany({ where: { taskId: id }, select: HISTORY_SELECT, orderBy: { changedAt: 'desc' } }),
  ]);

  return {
    task: { ...task, isOverdue: isOverdue(task) },
    comments,
    history,
    permissions: permissionsFor(task, actor),
  };
}

/**
 * What the caller may do with this task. The frontend uses it to decide which
 * controls to show; every mutation re-checks the same rules server-side.
 */
function permissionsFor(task, actor) {
  const admin = isAdmin(actor);
  const isAssignee = task.assignee?.id === actor.id;
  return {
    canEdit: admin,
    canEditNotes: admin || isAssignee,
    canChangeStatus: admin || (isAssignee && task.status !== 'cancelled'),
    allowedStatuses: admin ? null : isAssignee ? EMPLOYEE_STATUSES : [],
    canChangePriority: admin,
    canAssign: admin,
    canDelete: admin,
    canComment: true,
  };
}

async function listComments(id, actor) {
  await findVisible(id, actor, { id: true });
  return prisma.taskComment.findMany({ where: { taskId: id }, select: COMMENT_SELECT, orderBy: { createdAt: 'asc' } });
}

async function listHistory(id, actor) {
  await findVisible(id, actor, { id: true });
  return prisma.taskHistory.findMany({ where: { taskId: id }, select: HISTORY_SELECT, orderBy: { changedAt: 'desc' } });
}

// --- writes ----------------------------------------------------------------

async function create(data, actor) {
  const refs = await resolveReferences(data);
  assertDateOrder(data.startDate, data.dueDate);
  if (data.assigneeId) await assertAssignable(data.assigneeId);
  if (data.taskCode) await assertCodeAvailable(data.taskCode);

  const taskCode = data.taskCode || (await nextCode(prisma.task, 'taskCode', 'TSK', 4));
  const status = data.status || 'to_do';

  return prisma.$transaction(async (tx) => {
    const task = await tx.task.create({
      data: {
        title: data.title,
        description: data.description ?? null,
        notes: data.notes ?? null,
        startDate: data.startDate ?? null,
        dueDate: data.dueDate ?? null,
        dueTime: data.dueTime ?? null,
        priority: data.priority || 'medium',
        status,
        taskCode,
        clientId: refs.clientId,
        projectId: refs.projectId,
        departmentId: data.departmentId ?? null,
        assigneeId: data.assigneeId ?? null,
        createdById: actor.id,
        completedAt: status === 'completed' ? new Date() : null,
      },
      select: TASK_SELECT,
    });

    await tx.taskHistory.create({
      data: {
        taskId: task.id,
        changedById: actor.id,
        fieldName: 'created',
        newValue: truncate(`Task created${task.assignee ? ` and assigned to ${task.assignee.name}` : ''}`),
      },
    });

    await activity.log(tx, {
      userId: actor.id,
      action: 'CREATE_TASK',
      entityType: 'task',
      entityId: task.id,
      description: `Created task "${task.title}"`,
    });

    if (task.assignee) {
      await notifications.notify(
        tx,
        {
          userId: task.assignee.id,
          type: 'new_task',
          title: `New task: ${task.title}`,
          message: `${task.taskCode} · ${task.title} was created and assigned to you by ${actor.name}` +
            `${task.dueDate ? `, due ${task.dueDate.toISOString().slice(0, 10)}` : ''}.`,
          taskId: task.id,
        },
        { actorId: actor.id }
      );
    }

    return task;
  });
}

/**
 * Admins may change any field. An employee may change only EMPLOYEE_EDITABLE
 * fields, and only on a task assigned to them — sending anything else is a 403,
 * not a silent partial save, so a client bug cannot look like a success.
 */
async function update(id, data, actor) {
  const existing = await findVisible(id, actor);
  const admin = isAdmin(actor);

  if (!admin) {
    const disallowed = Object.keys(data).filter((k) => !EMPLOYEE_EDITABLE.includes(k));
    if (disallowed.length) {
      throw ApiError.forbidden(
        `Employees can only update ${EMPLOYEE_EDITABLE.join(', ')} on their tasks (not: ${disallowed.join(', ')})`,
        'FIELD_NOT_PERMITTED'
      );
    }
    assertIsAssignee(existing, actor);
  }

  const patch = {};
  const scalar = ['title', 'description', 'notes', 'startDate', 'dueDate', 'dueTime', 'priority', 'status', 'taskCode', 'departmentId'];
  for (const f of scalar) if (data[f] !== undefined) patch[f] = data[f];

  if (data.projectId !== undefined || data.clientId !== undefined) {
    // Client resolution when it is not sent explicitly:
    //   project set    -> derive the client from that project
    //   project removed -> keep the task's current client (removing a task from a
    //                     project should not also detach it from the client)
    let clientId = data.clientId;
    if (clientId === undefined) clientId = data.projectId ? undefined : existing.client?.id ?? null;

    const refs = await resolveReferences({
      projectId: data.projectId !== undefined ? data.projectId : existing.project?.id ?? null,
      clientId,
    });
    patch.projectId = refs.projectId;
    patch.clientId = refs.clientId;
  }

  if (data.assigneeId !== undefined) {
    if (data.assigneeId !== null && data.assigneeId !== existing.assignee?.id) {
      await assertAssignable(data.assigneeId);
    }
    patch.assigneeId = data.assigneeId;
  }
  if (data.departmentId) await assertDepartmentExists(data.departmentId);
  if (data.taskCode && data.taskCode !== existing.taskCode) await assertCodeAvailable(data.taskCode, id);

  assertDateOrder(
    patch.startDate !== undefined ? patch.startDate : existing.startDate,
    patch.dueDate !== undefined ? patch.dueDate : existing.dueDate
  );

  if (patch.status !== undefined && patch.status !== existing.status) {
    patch.completedAt = patch.status === 'completed' ? new Date() : null;
  }

  return applyChange(id, existing, patch, actor, 'UPDATE_TASK');
}

async function changeStatus(id, status, actor) {
  const existing = await findVisible(id, actor);

  if (!isAdmin(actor)) {
    assertIsAssignee(existing, actor);
    if (existing.status === 'cancelled') {
      throw ApiError.forbidden('This task was cancelled; only an admin can reopen it', 'TASK_CANCELLED');
    }
    if (!EMPLOYEE_STATUSES.includes(status)) {
      throw ApiError.forbidden(
        `Employees cannot set a task to "${status}". Allowed: ${EMPLOYEE_STATUSES.join(', ')}`,
        'STATUS_NOT_PERMITTED'
      );
    }
  }

  if (status === existing.status) return existing;

  return applyChange(
    id,
    existing,
    { status, completedAt: status === 'completed' ? new Date() : null },
    actor,
    'TASK_STATUS_CHANGE'
  );
}

async function changePriority(id, priority, actor) {
  const existing = await findVisible(id, actor);
  if (priority === existing.priority) return existing;
  return applyChange(id, existing, { priority }, actor, 'TASK_PRIORITY_CHANGE');
}

/** Assign, reassign, or unassign (assigneeId = null). */
async function assign(id, assigneeId, actor) {
  const existing = await findVisible(id, actor);
  if ((existing.assignee?.id ?? null) === assigneeId) return existing;
  if (assigneeId !== null) await assertAssignable(assigneeId);

  const action = assigneeId === null
    ? 'TASK_UNASSIGNED'
    : existing.assignee
      ? 'TASK_REASSIGNED'
      : 'TASK_ASSIGNED';

  return applyChange(id, existing, { assigneeId }, actor, action);
}

async function addComment(id, comment, actor) {
  const task = await findVisible(id, actor, { id: true, title: true });

  return prisma.$transaction(async (tx) => {
    const created = await tx.taskComment.create({
      data: { taskId: id, userId: actor.id, comment },
      select: COMMENT_SELECT,
    });
    await activity.log(tx, {
      userId: actor.id,
      action: 'ADD_TASK_COMMENT',
      entityType: 'task',
      entityId: id,
      description: `Commented on "${task.title}"`,
    });
    return created;
  });
}

/**
 * Comments and history cascade with the task. Subtasks are detached first
 * (their parent link is NO ACTION, since MySQL cannot cascade a table into
 * itself) so they survive as standalone tasks rather than blocking the delete.
 */
async function remove(id, actor) {
  const existing = await findVisible(id, actor, { id: true, title: true, taskCode: true });

  await prisma.$transaction(async (tx) => {
    await tx.task.updateMany({ where: { parentTaskId: id }, data: { parentTaskId: null } });
    await tx.task.delete({ where: { id } });
    await activity.log(tx, {
      userId: actor.id,
      action: 'DELETE_TASK',
      entityType: 'task',
      entityId: id,
      description: `Deleted task "${existing.title}"`,
    });
  });

  return { id };
}

// --- change + history ------------------------------------------------------

/**
 * Applies a patch and writes one task_history row per field that actually
 * changed, all in one transaction. History values are resolved to readable
 * names (not raw ids) so the log still makes sense after renames or deletions.
 */
async function applyChange(id, existing, patch, actor, action) {
  const changes = await diff(existing, patch);
  if (changes.length === 0) return existing;

  return prisma.$transaction(async (tx) => {
    const task = await tx.task.update({ where: { id }, data: patch, select: TASK_SELECT });

    // Assignment, reassignment, completion, approval and revision notifications,
    // committed together with the change.
    await notifications.forTaskChange(tx, existing, task, actor);

    await tx.taskHistory.createMany({
      data: changes.map((c) => ({
        taskId: id,
        changedById: actor.id,
        fieldName: c.field,
        oldValue: truncate(c.from),
        newValue: truncate(c.to),
      })),
    });

    await activity.logMany(tx, activityEntries(task, changes, actor, action));

    return task;
  });
}

/**
 * One activity entry per kind of change, so assignment, status, priority and
 * deadline changes are findable by their own action whichever endpoint made
 * them (a general edit can change several at once). Remaining field edits go
 * under the caller's action.
 */
function activityEntries(task, changes, actor, fallbackAction) {
  const ref = `"${task.title}"`;
  const entry = (action, description) => ({ userId: actor.id, action, entityType: 'task', entityId: task.id, description });
  const entries = [];
  const handled = new Set();

  const assignee = changes.find((c) => c.field === 'assignee');
  if (assignee) {
    handled.add('assignee');
    if (!assignee.to) entries.push(entry('TASK_UNASSIGNED', `${ref} unassigned from ${assignee.from}`));
    else if (!assignee.from) entries.push(entry('TASK_ASSIGNED', `${ref} assigned to ${assignee.to}`));
    else entries.push(entry('TASK_REASSIGNED', `${ref} reassigned from ${assignee.from} to ${assignee.to}`));
  }
  const status = changes.find((c) => c.field === 'status');
  if (status) {
    handled.add('status');
    entries.push(entry('TASK_STATUS_CHANGE', `${ref} status: ${status.from} → ${status.to}`));
  }
  const priority = changes.find((c) => c.field === 'priority');
  if (priority) {
    handled.add('priority');
    entries.push(entry('TASK_PRIORITY_CHANGE', `${ref} priority: ${priority.from} → ${priority.to}`));
  }
  const deadline = changes.filter((c) => c.field === 'dueDate' || c.field === 'dueTime');
  if (deadline.length) {
    deadline.forEach((c) => handled.add(c.field));
    entries.push(entry('TASK_DEADLINE_CHANGE', `${ref} deadline: ${deadline.map((c) => `${c.from ?? '—'} → ${c.to ?? '—'}`).join(', ')}`));
  }

  const rest = changes.filter((c) => !handled.has(c.field));
  if (rest.length) {
    const specific = ['TASK_ASSIGNED', 'TASK_REASSIGNED', 'TASK_UNASSIGNED', 'TASK_STATUS_CHANGE', 'TASK_PRIORITY_CHANGE'];
    entries.push(entry(specific.includes(fallbackAction) ? 'UPDATE_TASK' : fallbackAction, describe(task, rest)));
  }
  return entries;
}

const TRACKED = {
  title: (t) => t.title,
  description: (t) => t.description,
  notes: (t) => t.notes,
  status: (t) => t.status,
  priority: (t) => t.priority,
  startDate: (t) => fmtDate(t.startDate),
  dueDate: (t) => fmtDate(t.dueDate),
  dueTime: (t) => fmtTime(t.dueTime),
  taskCode: (t) => t.taskCode,
};

async function diff(existing, patch) {
  const changes = [];

  for (const [field, read] of Object.entries(TRACKED)) {
    if (patch[field] === undefined) continue;
    const from = read(existing);
    const to = read({ [field]: patch[field] });
    if ((from ?? null) !== (to ?? null)) changes.push({ field, from, to });
  }

  const relations = [
    ['assigneeId', 'assignee', 'user'],
    ['projectId', 'project', 'project'],
    ['clientId', 'client', 'client'],
    ['departmentId', 'department', 'department'],
  ];
  for (const [key, rel, model] of relations) {
    if (patch[key] === undefined) continue;
    const fromId = existing[rel]?.id ?? null;
    if (fromId === patch[key]) continue;
    const toName = patch[key] === null
      ? null
      : (await prisma[model].findUnique({ where: { id: patch[key] }, select: { name: true } }))?.name;
    changes.push({ field: rel, from: existing[rel]?.name ?? null, to: toName ?? null });
  }

  return changes;
}

function describe(task, changes) {
  const parts = changes.map((c) =>
    ['description', 'notes'].includes(c.field)
      ? `${c.field} updated`
      : `${c.field}: ${c.from ?? '—'} → ${c.to ?? '—'}`
  );
  return `"${task.title}" — ${parts.join('; ')}`;
}

// --- guards / helpers ------------------------------------------------------

/**
 * A task's client follows its project. Given a project, the client is derived
 * from it; a conflicting explicit client is rejected rather than silently
 * overridden.
 */
async function resolveReferences({ projectId, clientId }) {
  if (projectId) {
    const project = await prisma.project.findUnique({
      where: { id: projectId },
      select: { id: true, clientId: true },
    });
    if (!project) throw ApiError.badRequest('Selected project does not exist', 'INVALID_PROJECT');
    if (clientId && clientId !== project.clientId) {
      throw ApiError.badRequest('The selected project belongs to a different client', 'CLIENT_PROJECT_MISMATCH');
    }
    return { projectId, clientId: project.clientId };
  }

  if (clientId) {
    const client = await prisma.client.findUnique({ where: { id: clientId }, select: { id: true } });
    if (!client) throw ApiError.badRequest('Selected client does not exist', 'INVALID_CLIENT');
  }
  return { projectId: projectId ?? null, clientId: clientId ?? null };
}

function assertIsAssignee(task, actor) {
  if (task.assignee?.id !== actor.id) {
    throw ApiError.forbidden('You can only change tasks assigned to you', 'NOT_ASSIGNEE');
  }
}

async function assertAssignable(userId) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { status: true, name: true } });
  if (!user) throw ApiError.badRequest('Selected assignee does not exist', 'INVALID_ASSIGNEE');
  if (user.status !== 'active') {
    throw ApiError.badRequest(`${user.name} is inactive and cannot be assigned tasks`, 'INACTIVE_ASSIGNEE');
  }
}

async function assertDepartmentExists(departmentId) {
  const d = await prisma.department.findUnique({ where: { id: departmentId }, select: { id: true } });
  if (!d) throw ApiError.badRequest('Selected department does not exist', 'INVALID_DEPARTMENT');
}

async function assertCodeAvailable(taskCode, exceptId = null) {
  const found = await prisma.task.findUnique({ where: { taskCode }, select: { id: true } });
  if (found && found.id !== exceptId) {
    throw ApiError.badRequest(`Task code "${taskCode}" is already taken`, 'DUPLICATE_FIELD');
  }
}

function assertDateOrder(start, due) {
  if (start && due && new Date(due) < new Date(start)) {
    throw ApiError.badRequest('Due date cannot be before the start date', 'INVALID_DATE_RANGE');
  }
}

function fmtDate(d) {
  return d ? new Date(d).toISOString().slice(0, 10) : null;
}

function fmtTime(d) {
  return d ? new Date(d).toISOString().slice(11, 16) : null;
}

function truncate(v) {
  if (v === null || v === undefined) return null;
  const s = String(v);
  return s.length > 255 ? `${s.slice(0, 252)}...` : s;
}

module.exports = {
  list,
  getDetail,
  listComments,
  listHistory,
  create,
  update,
  changeStatus,
  changePriority,
  assign,
  addComment,
  remove,
  EMPLOYEE_STATUSES,
};
