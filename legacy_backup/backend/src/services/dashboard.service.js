const { prisma } = require('../config/database');
const { startOfTodayUtc, addDaysUtc } = require('../utils/dates');

/**
 * "What work do I need to complete today?"
 *
 * Everything here is the caller's OWN assigned work — not tasks they created,
 * and not the rest of their project team's tasks. Those are visible on the task
 * list, but they are not this person's to-do list.
 *
 * Definitions:
 *   open        status is not completed or cancelled
 *   pending     open and not yet started or blocked: to_do, waiting,
 *               pending_approval, revision_required
 *   in progress status in_progress
 *   due today   open, due date == today
 *   overdue     open, due date <  today
 *   upcoming    open, due date in (today, today + UPCOMING_DAYS]
 *   high prio   open, priority high or urgent
 *   completed   completed within the last RECENT_DAYS
 */
const UPCOMING_DAYS = 7;
const RECENT_DAYS = 7;
const LIST_LIMIT = 20;
const PENDING_STATUSES = ['to_do', 'waiting', 'pending_approval', 'revision_required'];
const PRIORITY_RANK = { urgent: 4, high: 3, medium: 2, low: 1 };

const TASK_SELECT = {
  id: true,
  taskCode: true,
  title: true,
  status: true,
  priority: true,
  startDate: true,
  dueDate: true,
  dueTime: true,
  completedAt: true,
  updatedAt: true,
  client: { select: { id: true, name: true } },
  project: { select: { id: true, name: true } },
  _count: { select: { comments: true } },
};

/**
 * Priority (urgent first) -> due date (earliest first, undated last) ->
 * due time (earliest first, untimed last) -> id for a stable order.
 * Done in JS rather than SQL because MySQL cannot express "nulls last" for both
 * date columns in one ORDER BY, and a single person's open work is small.
 */
function compareTasks(a, b) {
  const p = (PRIORITY_RANK[b.priority] || 0) - (PRIORITY_RANK[a.priority] || 0);
  if (p) return p;
  const d = nullsLast(a.dueDate, b.dueDate);
  if (d) return d;
  const t = nullsLast(a.dueTime, b.dueTime);
  if (t) return t;
  return a.id - b.id;
}

function nullsLast(x, y) {
  if (!x && !y) return 0;
  if (!x) return 1;
  if (!y) return -1;
  return new Date(x) - new Date(y);
}

const dayKey = (d) => new Date(d).toISOString().slice(0, 10);

async function forUser(user, { today: todayParam } = {}) {
  // The browser sends its own calendar date, so "today" means the user's today,
  // not the server's UTC day (which lags IST until 05:30).
  const today = todayParam || startOfTodayUtc();
  const todayKey = dayKey(today);
  const upcomingEnd = addDaysUtc(today, UPCOMING_DAYS);
  const recentFrom = addDaysUtc(today, -RECENT_DAYS);

  const [openRows, completedRows] = await Promise.all([
    prisma.task.findMany({
      where: { assigneeId: user.id, status: { notIn: ['completed', 'cancelled'] } },
      select: TASK_SELECT,
    }),
    prisma.task.findMany({
      where: { assigneeId: user.id, status: 'completed', completedAt: { gte: recentFrom } },
      select: TASK_SELECT,
      orderBy: { completedAt: 'desc' },
      take: LIST_LIMIT,
    }),
  ]);

  const open = openRows.map(shape).sort(compareTasks);

  const dueToday = open.filter((t) => t.dueDate && dayKey(t.dueDate) === todayKey);
  const overdue = open.filter((t) => t.dueDate && dayKey(t.dueDate) < todayKey);
  const upcoming = open.filter(
    (t) => t.dueDate && dayKey(t.dueDate) > todayKey && new Date(t.dueDate) <= upcomingEnd
  );
  const highPriority = open.filter((t) => t.priority === 'high' || t.priority === 'urgent');
  const pending = open.filter((t) => PENDING_STATUSES.includes(t.status));
  const inProgress = open.filter((t) => t.status === 'in_progress');

  const list = (items) => ({ count: items.length, tasks: items.slice(0, LIST_LIMIT) });

  return {
    today: todayKey,
    summary: {
      pending: pending.length,
      inProgress: inProgress.length,
      dueToday: dueToday.length,
      overdue: overdue.length,
      total: open.length,
    },
    dueToday: list(dueToday),
    overdue: list(overdue),
    highPriority: list(highPriority),
    pending: list(pending),
    upcoming: { ...list(upcoming), days: UPCOMING_DAYS },
    recentlyCompleted: {
      count: completedRows.length,
      days: RECENT_DAYS,
      tasks: completedRows.map(shape),
    },
  };
}

function shape({ _count, ...task }) {
  return { ...task, commentCount: _count.comments };
}

module.exports = { forUser, compareTasks, PENDING_STATUSES };
