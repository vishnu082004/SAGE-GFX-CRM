/**
 * The single definition of the numbers shown on dashboards and in reports.
 * The admin dashboard, the employee dashboard and the monthly reports all read
 * from here, so "pending" or "overdue" means the same thing everywhere.
 *
 *   Open          status not completed / cancelled
 *   Pending       open and not started or blocked: to_do, waiting,
 *                 pending_approval, revision_required
 *   In progress   in_progress
 *   Overdue       open, due date before today
 *   Due today     open, due date = today
 *   Completion    completed ÷ (all − cancelled); null when nothing counts
 *
 *   Active project     not_started, in_progress, pending_approval, revision_required
 *   Pending approval   task in pending_approval, or content awaiting a decision
 *                      (client review of plan/final, or SMM review)
 */

const CLOSED_TASK = ['completed', 'cancelled'];
const PENDING_TASK = ['to_do', 'waiting', 'pending_approval', 'revision_required'];
const ACTIVE_PROJECT = ['not_started', 'in_progress', 'pending_approval', 'revision_required'];
const AWAITING_APPROVAL_CONTENT = ['plan_review', 'smm_review', 'final_review'];
const APPROVED_CONTENT = ['approved', 'published'];
const PRIORITY_RANK = { urgent: 4, high: 3, medium: 2, low: 1 };

const dateKey = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);

/** Buckets for one task, given today's calendar date (YYYY-MM-DD). */
function classifyTask(task, todayKey) {
  const open = !CLOSED_TASK.includes(task.status);
  const due = dateKey(task.dueDate);
  return {
    open,
    completed: task.status === 'completed',
    cancelled: task.status === 'cancelled',
    pending: PENDING_TASK.includes(task.status),
    inProgress: task.status === 'in_progress',
    overdue: open && !!due && due < todayKey,
    dueToday: open && due === todayKey,
  };
}

/** Counts over a task list: { total, completed, pending, inProgress, overdue, dueToday, cancelled, open, completionRate }. */
function summariseTasks(tasks, todayKey) {
  const s = { total: 0, completed: 0, pending: 0, inProgress: 0, overdue: 0, dueToday: 0, cancelled: 0, open: 0 };
  for (const t of tasks) {
    const c = classifyTask(t, todayKey);
    s.total += 1;
    if (c.completed) s.completed += 1;
    if (c.cancelled) s.cancelled += 1;
    if (c.open) s.open += 1;
    if (c.pending) s.pending += 1;
    if (c.inProgress) s.inProgress += 1;
    if (c.overdue) s.overdue += 1;
    if (c.dueToday) s.dueToday += 1;
  }
  s.completionRate = completionRate(s.completed, s.total, s.cancelled);
  return s;
}

/** Percentage rounded to one decimal, or null when there is nothing to measure. */
function completionRate(completed, total, cancelled = 0) {
  const countable = total - cancelled;
  if (countable <= 0) return null;
  return Math.round((completed / countable) * 1000) / 10;
}

/**
 * Which department a task's work counts towards: the task's own department,
 * or — when the task has none — the assignee's department.
 */
function taskDepartmentId(task) {
  return task.departmentId ?? task.assignee?.departmentId ?? null;
}

/** Priority (urgent first) → due date (undated last) → id. */
function byPriorityThenDue(a, b) {
  const p = (PRIORITY_RANK[b.priority] || 0) - (PRIORITY_RANK[a.priority] || 0);
  if (p) return p;
  const da = dateKey(a.dueDate);
  const db = dateKey(b.dueDate);
  if (da !== db) {
    if (!da) return 1;
    if (!db) return -1;
    return da < db ? -1 : 1;
  }
  return a.id - b.id;
}

module.exports = {
  CLOSED_TASK,
  PENDING_TASK,
  ACTIVE_PROJECT,
  AWAITING_APPROVAL_CONTENT,
  APPROVED_CONTENT,
  PRIORITY_RANK,
  classifyTask,
  summariseTasks,
  completionRate,
  byPriorityThenDue,
  taskDepartmentId,
  dateKey,
};
