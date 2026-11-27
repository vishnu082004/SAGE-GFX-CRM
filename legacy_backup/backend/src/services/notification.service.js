const { prisma } = require('../config/database');
const ApiError = require('../utils/ApiError');
const { parsePaging, buildPagination } = require('../utils/pagination');
const { businessDateKey } = require('./attendance.service');

/**
 * In-app notifications.
 *
 * WHO GETS WHAT
 *   Notifications are addressed to a single user and are only ever read back by
 *   that user. They are created only for people who are already authorised to
 *   see the related record (a task's assignee or creator, a content item's SMM
 *   owner or designer), so a notification never discloses something its
 *   recipient could not open.
 *
 * NEVER NOTIFY THE ACTOR
 *   The person who made a change is not notified about it.
 *
 * TWO KINDS
 *   Event notifications are written inside the transaction of the change that
 *   caused them, so they exist exactly when the change does.
 *   Reminders (deadline approaching, overdue) come from a sweep; a unique
 *   dedupe key makes a repeated sweep create each reminder once. The key
 *   includes the due date, so moving a deadline produces a fresh reminder.
 */

const OPEN_TASK = { notIn: ['completed', 'cancelled'] };
const SWEEP_INTERVAL_MS = 30 * 60 * 1000;
const DAY_MS = 86400000;

const LABELS = {
  new_task: 'New task',
  task_assigned: 'Task assigned',
  reassignment: 'Reassignment',
  production_task: 'Production task',
  deadline_approaching: 'Deadline approaching',
  overdue: 'Overdue',
  approval_update: 'Approval update',
  revision_request: 'Revision request',
  task_completed: 'Task completed',
};

// ---------------------------------------------------------------------------
// Creating
// ---------------------------------------------------------------------------

/**
 * Queues notifications inside `db` (a transaction or the client).
 * Entries without a recipient, addressed to the actor, or to inactive users are
 * dropped. Returns the number written.
 */
async function notify(db, entries, { actorId = null } = {}) {
  const list = (Array.isArray(entries) ? entries : [entries]).filter(
    (e) => e && e.userId && e.userId !== actorId
  );
  if (!list.length) return 0;

  const recipients = await db.user.findMany({
    where: { id: { in: [...new Set(list.map((e) => e.userId))] }, status: 'active' },
    select: { id: true },
  });
  const active = new Set(recipients.map((r) => r.id));

  const data = list
    .filter((e) => active.has(e.userId))
    .map((e) => ({
      userId: e.userId,
      type: e.type,
      title: clip(e.title, 150),
      message: e.message ?? null,
      relatedTaskId: e.taskId ?? null,
      relatedContentId: e.contentId ?? null,
      dedupeKey: e.dedupeKey ?? null,
    }));
  if (!data.length) return 0;

  const result = await db.notification.createMany({ data, skipDuplicates: true });
  return result.count;
}

/**
 * Notifications implied by a change to a task. Called with the task before and
 * after, inside the change's transaction.
 */
async function forTaskChange(db, before, after, actor) {
  const events = [];
  const ref = `${after.taskCode ? `${after.taskCode} · ` : ''}${after.title}`;
  const by = actor?.name ? ` by ${actor.name}` : '';
  const oldAssignee = before.assignee?.id ?? null;
  const newAssignee = after.assignee?.id ?? null;

  if (oldAssignee !== newAssignee) {
    if (!oldAssignee && newAssignee) {
      events.push({ userId: newAssignee, type: 'task_assigned', title: `Task assigned to you: ${after.title}`, message: `${ref} was assigned to you${by}.`, taskId: after.id });
    } else if (oldAssignee && newAssignee) {
      events.push({ userId: newAssignee, type: 'reassignment', title: `Task reassigned to you: ${after.title}`, message: `${ref} was reassigned to you from ${before.assignee.name}${by}.`, taskId: after.id });
      events.push({ userId: oldAssignee, type: 'reassignment', title: `Task reassigned: ${after.title}`, message: `${ref} is now assigned to ${after.assignee.name}${by}.`, taskId: after.id });
    } else {
      events.push({ userId: oldAssignee, type: 'reassignment', title: `Task unassigned: ${after.title}`, message: `You were removed from ${ref}${by}.`, taskId: after.id });
    }
  }

  if (before.status !== after.status) {
    const creator = after.createdBy?.id ?? null;
    if (after.status === 'completed') {
      events.push({ userId: creator, type: 'task_completed', title: `Task completed: ${after.title}`, message: `${ref} was marked completed${by}.`, taskId: after.id });
    }
    if (after.status === 'pending_approval') {
      events.push({ userId: creator, type: 'approval_update', title: `Awaiting your approval: ${after.title}`, message: `${ref} was submitted for approval${by}.`, taskId: after.id });
    }
    if (after.status === 'revision_required') {
      events.push({ userId: newAssignee, type: 'revision_request', title: `Revision required: ${after.title}`, message: `${ref} needs changes${by}.`, taskId: after.id });
    }
  }

  return notify(db, events, { actorId: actor?.id });
}

// ---------------------------------------------------------------------------
// Reminders
// ---------------------------------------------------------------------------

/**
 * Deadline-approaching (due today or tomorrow) and overdue reminders for open,
 * assigned tasks. Idempotent. Pass userId to sweep one person only.
 */
async function runReminderSweep({ userId } = {}) {
  const todayKey = businessDateKey();
  const today = new Date(`${todayKey}T00:00:00.000Z`);
  const tomorrow = new Date(today.getTime() + DAY_MS);

  const where = {
    status: OPEN_TASK,
    assigneeId: userId ? userId : { not: null },
    dueDate: { not: null, lte: tomorrow },
    assignee: { status: 'active' },
  };

  const tasks = await prisma.task.findMany({
    where,
    select: { id: true, title: true, taskCode: true, dueDate: true, dueTime: true, assigneeId: true },
  });

  const entries = tasks.map((t) => {
    const due = t.dueDate.toISOString().slice(0, 10);
    const ref = `${t.taskCode ? `${t.taskCode} · ` : ''}${t.title}`;
    const at = t.dueTime ? ` at ${t.dueTime.toISOString().slice(11, 16)}` : '';

    if (t.dueDate < today) {
      return {
        userId: t.assigneeId, type: 'overdue', taskId: t.id,
        title: `Overdue: ${t.title}`,
        message: `${ref} was due on ${due}.`,
        dedupeKey: `overdue:task:${t.id}:${due}`,
      };
    }
    return {
      userId: t.assigneeId, type: 'deadline_approaching', taskId: t.id,
      title: `${due === todayKey ? 'Due today' : 'Due tomorrow'}: ${t.title}`,
      message: `${ref} is due ${due === todayKey ? 'today' : 'tomorrow'} (${due}${at}).`,
      dedupeKey: `deadline:task:${t.id}:${due}`,
    };
  });

  return notify(prisma, entries);
}

let sweepTimer = null;
function startSweeper() {
  if (sweepTimer) return;
  const run = () =>
    runReminderSweep().catch((err) =>
      // eslint-disable-next-line no-console
      console.error('[notifications] reminder sweep failed:', err.message)
    );
  run();
  sweepTimer = setInterval(run, SWEEP_INTERVAL_MS);
  sweepTimer.unref();
}

// ---------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------

const SELECT = {
  id: true,
  type: true,
  title: true,
  message: true,
  isRead: true,
  readAt: true,
  createdAt: true,
  relatedTaskId: true,
  relatedContentId: true,
};

/**
 * Where a notification leads. Tasks link to their page. Content links to the
 * calendar page only — the content item's sheet ID is never put in a URL, and
 * the internal content row id is not exposed.
 */
function shape(n) {
  const { relatedTaskId, relatedContentId, ...rest } = n;
  let link = null;
  if (relatedTaskId) link = `/tasks/${relatedTaskId}`;
  else if (relatedContentId) link = '/content';
  return { ...rest, label: LABELS[n.type] || n.type, link };
}

async function list(user, query = {}) {
  await runReminderSweep({ userId: user.id });

  const paging = parsePaging(query, 20);
  const where = { userId: user.id };
  if (query.status === 'unread') where.isRead = false;
  if (query.status === 'read') where.isRead = true;
  if (query.type) where.type = query.type;

  const [total, rows, unreadCount] = await prisma.$transaction([
    prisma.notification.count({ where }),
    prisma.notification.findMany({
      where,
      select: SELECT,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: paging.skip,
      take: paging.take,
    }),
    prisma.notification.count({ where: { userId: user.id, isRead: false } }),
  ]);

  return {
    notifications: rows.map(shape),
    unreadCount,
    pagination: buildPagination(paging, total, rows.length),
  };
}

async function unreadCount(user) {
  await runReminderSweep({ userId: user.id });
  return prisma.notification.count({ where: { userId: user.id, isRead: false } });
}

/** Another user's notification is reported as not found, never as forbidden. */
async function setRead(user, id, isRead) {
  const result = await prisma.notification.updateMany({
    where: { id, userId: user.id },
    data: { isRead, readAt: isRead ? new Date() : null },
  });
  if (result.count === 0) throw ApiError.notFound('Notification not found');

  const [notification, count] = await Promise.all([
    prisma.notification.findUnique({ where: { id }, select: SELECT }),
    prisma.notification.count({ where: { userId: user.id, isRead: false } }),
  ]);
  return { notification: shape(notification), unreadCount: count };
}

async function markAllRead(user) {
  const result = await prisma.notification.updateMany({
    where: { userId: user.id, isRead: false },
    data: { isRead: true, readAt: new Date() },
  });
  return { updated: result.count, unreadCount: 0 };
}

function clip(s, n) {
  if (!s) return s;
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

module.exports = {
  notify,
  forTaskChange,
  runReminderSweep,
  startSweeper,
  list,
  unreadCount,
  setRead,
  markAllRead,
  LABELS,
};
