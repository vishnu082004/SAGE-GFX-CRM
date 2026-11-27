/**
 * Display labels and colour tones for the backend enums. The enum values
 * themselves belong to the API; only presentation lives here.
 */
export const CLIENT_STATUS = {
  active: { label: 'Active', tone: 'green' },
  inactive: { label: 'Inactive', tone: 'grey' },
  on_hold: { label: 'On Hold', tone: 'amber' },
  completed: { label: 'Completed', tone: 'blue' },
};

export const PROJECT_STATUS = {
  not_started: { label: 'Not Started', tone: 'grey' },
  in_progress: { label: 'In Progress', tone: 'blue' },
  pending_approval: { label: 'Pending Approval', tone: 'purple' },
  revision_required: { label: 'Revision Required', tone: 'amber' },
  completed: { label: 'Completed', tone: 'green' },
  on_hold: { label: 'On Hold', tone: 'amber' },
  cancelled: { label: 'Cancelled', tone: 'red' },
};

export const TASK_STATUS = {
  to_do: { label: 'To Do', tone: 'grey' },
  in_progress: { label: 'In Progress', tone: 'blue' },
  waiting: { label: 'Waiting', tone: 'amber' },
  pending_approval: { label: 'Pending Approval', tone: 'purple' },
  revision_required: { label: 'Revision Required', tone: 'amber' },
  completed: { label: 'Completed', tone: 'green' },
  cancelled: { label: 'Cancelled', tone: 'red' },
};

export const PRIORITY = {
  low: { label: 'Low', tone: 'grey' },
  medium: { label: 'Medium', tone: 'blue' },
  high: { label: 'High', tone: 'amber' },
  urgent: { label: 'Urgent', tone: 'red' },
};

export const COMM_TYPE = {
  whatsapp: 'WhatsApp',
  phone: 'Phone',
  email: 'Email',
  meeting: 'Meeting',
  other: 'Other',
};

/** A person's attendance for one day, as computed by the API. */
export const ATTENDANCE_STATUS = {
  present: { label: 'Present', tone: 'green' },
  active: { label: 'Logged in', tone: 'blue' },
  missed_logout: { label: 'Missed logout', tone: 'amber' },
  absent: { label: 'Absent', tone: 'red' },
  not_logged_in: { label: 'Not logged in', tone: 'grey' },
  off: { label: 'Weekly off', tone: 'grey' },
  upcoming: { label: '—', tone: 'grey' },
  not_joined: { label: 'Not joined', tone: 'grey' },
};

/** One login session. */
export const SESSION_STATUS = {
  open: { label: 'Open', tone: 'blue' },
  closed: { label: 'Closed', tone: 'green' },
  auto_closed: { label: 'Auto-closed', tone: 'amber' },
};

/** SMM workflow stages, in workflow order. */
export const CONTENT_STAGE = {
  planning: { label: 'Planning', tone: 'grey' },
  plan_review: { label: 'Client Review (Plan)', tone: 'purple' },
  plan_changes_requested: { label: 'Changes Requested', tone: 'amber' },
  plan_approved: { label: 'Plan Approved', tone: 'blue' },
  in_production: { label: 'In Production', tone: 'blue' },
  smm_review: { label: 'SMM Review', tone: 'purple' },
  final_review: { label: 'Client Review (Final)', tone: 'purple' },
  revision_requested: { label: 'Revision Requested', tone: 'amber' },
  approved: { label: 'Approved', tone: 'green' },
  published: { label: 'Published', tone: 'green' },
  cancelled: { label: 'Cancelled', tone: 'red' },
};

export const CLIENT_APPROVAL = {
  not_sent: { label: 'Not sent', tone: 'grey' },
  pending: { label: 'Awaiting client', tone: 'purple' },
  approved: { label: 'Client approved', tone: 'green' },
  changes_requested: { label: 'Changes requested', tone: 'amber' },
};

export const NOTIFICATION_TYPE = {
  new_task: { label: 'New task', tone: 'blue' },
  task_assigned: { label: 'Assigned', tone: 'blue' },
  reassignment: { label: 'Reassigned', tone: 'purple' },
  production_task: { label: 'Production', tone: 'purple' },
  deadline_approaching: { label: 'Due soon', tone: 'amber' },
  overdue: { label: 'Overdue', tone: 'red' },
  approval_update: { label: 'Approval', tone: 'green' },
  revision_request: { label: 'Revision', tone: 'amber' },
  task_completed: { label: 'Completed', tone: 'green' },
};

export const COMM_TYPE_PILL = {
  whatsapp: { label: 'WhatsApp', tone: 'green' },
  phone: { label: 'Phone call', tone: 'blue' },
  email: { label: 'Email', tone: 'purple' },
  meeting: { label: 'Meeting', tone: 'amber' },
  other: { label: 'Other', tone: 'grey' },
};

/** Turns a label map into <option> pairs, preserving declaration order. */
export const optionsOf = (map) =>
  Object.entries(map).map(([value, v]) => ({ value, label: v.label ?? v }));
