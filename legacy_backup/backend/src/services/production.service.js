const env = require('../config/env');
const ApiError = require('../utils/ApiError');
const { computeProductionDeadline, DeadlineError } = require('../utils/productionDeadline');
const { businessDateKey } = require('./attendance.service');
const notifications = require('./notification.service');
const activity = require('./activity.service');
const { canonicalDepartmentName } = require('../constants/departments');

/**
 * Production automation for the content workflow.
 *
 * Every content item that goes into production gets two linked tasks:
 *
 *   PARENT  "Content: <topic>"            SMM owner, due on the FINAL deadline
 *     └─ CHILD "Produce <type>: <topic>"  designer/editor, due on the PRODUCTION deadline
 *
 * Both carry tasks.content_id. The child points at the parent through
 * tasks.parent_task_id — that link is how they are told apart (parent: null).
 * Deadline rules live in utils/productionDeadline.js.
 */

const dateFromKey = (k) => (k ? new Date(`${k}T00:00:00.000Z`) : null);
const dateKey = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);
const truncate = (s, n) => (s && s.length > n ? `${s.slice(0, n - 3)}...` : s);

function isProductionStaff(user) {
  const dept = String(canonicalDepartmentName(user.department?.name) || '').toLowerCase();
  return env.productionDepartments.includes(dept);
}

/** Only graphic designers and video/reel editors can be given production work. */
function assertProductionStaff(user) {
  if (!isProductionStaff(user)) {
    throw ApiError.badRequest(
      `${user.name} is not in a production department (${env.productionDepartments.join(', ')}). ` +
        'Assign production to a graphic designer or a video / reel editor.',
      'NOT_PRODUCTION_STAFF'
    );
  }
}

/** Applies the deadline rules for "today" in the business timezone. */
function deadlineFor(finalDeadlineKey) {
  try {
    return computeProductionDeadline(finalDeadlineKey, {
      today: businessDateKey(),
      weeklyOffDays: env.weeklyOffDays,
    });
  } catch (err) {
    if (err instanceof DeadlineError) throw ApiError.badRequest(err.message, err.code);
    throw err;
  }
}

async function findParent(tx, contentId) {
  return tx.task.findFirst({
    where: { contentId, parentTaskId: null, status: { not: 'cancelled' } },
    orderBy: { id: 'desc' },
  });
}

async function findProduction(tx, contentId) {
  return tx.task.findFirst({
    where: { contentId, parentTaskId: { not: null }, status: { not: 'cancelled' } },
    orderBy: { id: 'desc' },
  });
}

async function nextTaskCode(tx) {
  const rows = await tx.task.findMany({ where: { taskCode: { startsWith: 'TSK' } }, select: { taskCode: true } });
  const max = rows.reduce((m, r) => Math.max(m, parseInt(r.taskCode.slice(3), 10) || 0), 0);
  return `TSK${String(max + 1).padStart(4, '0')}`;
}

async function writeHistory(tx, taskId, actor, entries) {
  if (!entries.length) return;
  await tx.taskHistory.createMany({
    data: entries.map(([fieldName, oldValue, newValue]) => ({
      taskId,
      changedById: actor.id,
      fieldName,
      oldValue: oldValue ?? null,
      newValue: truncate(newValue ?? null, 255),
    })),
  });
}

function describe(m, deadline, finalKey) {
  return [
    `Content: ${m.contentTopic}`,
    m.contentType && `Content type: ${m.contentType}`,
    m.platform && `Platform: ${m.platform}`,
    m.caption && `Caption: ${m.caption}`,
    `Final deadline: ${finalKey}`,
    `Production deadline: ${deadline.productionDeadline} (final deadline − 2 days${deadline.notes.length ? `; ${deadline.notes.join('; ')}` : ''})`,
  ]
    .filter(Boolean)
    .join('\n');
}

/** The SMM owner's parent task for the content item; created on first production assignment. */
async function ensureParent(tx, m, finalKey, actor) {
  const existing = await findParent(tx, m.id);
  if (existing) return existing;

  const owner = m.assignedToId
    ? await tx.user.findUnique({ where: { id: m.assignedToId }, select: { departmentId: true } })
    : null;

  const parent = await tx.task.create({
    data: {
      title: truncate(`Content: ${m.contentTopic}`, 200),
      description: [
        'Parent task for this content item. Production work is tracked in its subtask.',
        m.contentType && `Content type: ${m.contentType}`,
        m.platform && `Platform: ${m.platform}`,
      ].filter(Boolean).join('\n'),
      taskCode: await nextTaskCode(tx),
      clientId: m.clientId,
      departmentId: owner?.departmentId ?? null,
      assigneeId: m.assignedToId,
      createdById: actor.id,
      contentId: m.id,
      dueDate: dateFromKey(finalKey),
      priority: 'medium',
      status: 'in_progress',
    },
  });
  await writeHistory(tx, parent.id, actor, [['created', null, 'Content task created when production was assigned']]);
  return parent;
}

/**
 * Creates the production subtask, or updates it on reassignment (new assignee,
 * possibly another department). Returns nothing; everything happens in `tx`.
 */
async function assign(tx, m, { assignee, deadline, actor }) {
  const finalKey = deadline.finalDeadline;
  const parent = await ensureParent(tx, m, finalKey, actor);
  const existing = await findProduction(tx, m.id);
  const title = truncate(`Produce ${m.contentType || 'creative'}: ${m.contentTopic}`, 200);

  if (existing) {
    const changes = [];
    if (existing.assigneeId !== assignee.id) changes.push(['assignee', null, assignee.name]);
    if (dateKey(existing.dueDate) !== deadline.productionDeadline) changes.push(['dueDate', dateKey(existing.dueDate), deadline.productionDeadline]);
    if (existing.priority !== deadline.priority) changes.push(['priority', existing.priority, deadline.priority]);
    await tx.task.update({
      where: { id: existing.id },
      data: {
        assigneeId: assignee.id,
        departmentId: assignee.departmentId,
        dueDate: dateFromKey(deadline.productionDeadline),
        priority: deadline.priority,
        description: describe(m, deadline, finalKey),
      },
    });
    await writeHistory(tx, existing.id, actor, changes);

    if (existing.assigneeId !== assignee.id) {
      const previous = existing.assigneeId
        ? await tx.user.findUnique({ where: { id: existing.assigneeId }, select: { name: true } })
        : null;
      await notifications.notify(tx, [
        {
          userId: assignee.id, type: 'production_task', taskId: existing.id, contentId: m.id,
          title: `Production task assigned to you: ${m.contentTopic}`,
          message: `${existing.taskCode} · ${title} is now yours${previous ? ` (from ${previous.name})` : ''}. Due ${deadline.productionDeadline}, priority ${deadline.priority}.`,
        },
        {
          userId: existing.assigneeId, type: 'reassignment', taskId: existing.id, contentId: m.id,
          title: `Production task reassigned: ${m.contentTopic}`,
          message: `${existing.taskCode} · ${title} was reassigned to ${assignee.name} by ${actor.name}.`,
        },
      ], { actorId: actor.id });
      await activity.log(tx, {
        userId: actor.id, action: 'PRODUCTION_TASK_REASSIGNED', entityType: 'task', entityId: existing.id,
        description: `${existing.taskCode} "${title}" reassigned from ${previous?.name ?? 'nobody'} to ${assignee.name}`,
      });
    }
    return;
  }

  const task = await tx.task.create({
    data: {
      title,
      description: describe(m, deadline, finalKey),
      taskCode: await nextTaskCode(tx),
      clientId: m.clientId,
      departmentId: assignee.departmentId,
      assigneeId: assignee.id,
      createdById: actor.id,
      contentId: m.id,
      parentTaskId: parent.id,
      startDate: dateFromKey(businessDateKey()),
      dueDate: dateFromKey(deadline.productionDeadline),
      priority: deadline.priority,
      status: 'to_do',
    },
  });
  await writeHistory(tx, task.id, actor, [[
    'created',
    null,
    `Production task created automatically for ${assignee.name}, due ${deadline.productionDeadline}` +
      (deadline.compressed ? ' (compressed window)' : ''),
  ]]);

  await activity.log(tx, {
    userId: actor.id, action: 'PRODUCTION_TASK_CREATED', entityType: 'task', entityId: task.id,
    description: `${task.taskCode} "${title}" created for ${assignee.name}, due ${deadline.productionDeadline} (${deadline.priority}), subtask of ${parent.taskCode}`,
  });

  await notifications.notify(tx, {
    userId: assignee.id, type: 'production_task', taskId: task.id, contentId: m.id,
    title: `New production task: ${m.contentTopic}`,
    message: `${task.taskCode} · ${title} was assigned to you by ${actor.name}. ` +
      `Production deadline ${deadline.productionDeadline} (final ${finalKey}), priority ${deadline.priority}.`,
  }, { actorId: actor.id });
}

/**
 * The final deadline changed: recompute the production deadline and priority,
 * and move the parent's due date. Completed/cancelled production is left alone.
 * Throws 400 (and the caller's transaction rolls back) if the new final
 * deadline is missing, invalid, or already past while production is active.
 */
async function recalculate(tx, m, newFinalKey, actor) {
  const production = await findProduction(tx, m.id);
  const parent = await findParent(tx, m.id);

  if (parent && dateKey(parent.dueDate) !== newFinalKey) {
    await tx.task.update({ where: { id: parent.id }, data: { dueDate: dateFromKey(newFinalKey) } });
    await writeHistory(tx, parent.id, actor, [['dueDate', dateKey(parent.dueDate), newFinalKey]]);
  }

  if (!production || ['completed', 'cancelled'].includes(production.status)) return null;

  const deadline = deadlineFor(newFinalKey);
  const changes = [];
  if (dateKey(production.dueDate) !== deadline.productionDeadline) changes.push(['dueDate', dateKey(production.dueDate), deadline.productionDeadline]);
  if (production.priority !== deadline.priority) changes.push(['priority', production.priority, deadline.priority]);

  await tx.task.update({
    where: { id: production.id },
    data: {
      dueDate: dateFromKey(deadline.productionDeadline),
      priority: deadline.priority,
      description: describe(m, deadline, newFinalKey),
    },
  });
  await writeHistory(tx, production.id, actor, changes);
  return deadline;
}

async function setStatus(tx, task, status, actor) {
  if (!task || task.status === status) return;
  await tx.task.update({
    where: { id: task.id },
    data: { status, completedAt: status === 'completed' ? new Date() : null },
  });
  await writeHistory(tx, task.id, actor, [['status', task.status, status]]);
}

const setProductionStatus = async (tx, contentId, status, actor) =>
  setStatus(tx, await findProduction(tx, contentId), status, actor);

const setParentStatus = async (tx, contentId, status, actor) =>
  setStatus(tx, await findParent(tx, contentId), status, actor);

module.exports = {
  isProductionStaff,
  assertProductionStaff,
  deadlineFor,
  assign,
  recalculate,
  setProductionStatus,
  setParentStatus,
  findProduction,
  findParent,
};
