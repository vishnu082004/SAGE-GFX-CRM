const { prisma } = require('../config/database');
const ApiError = require('../utils/ApiError');
const requestContext = require('../utils/requestContext');
const { parsePaging, buildPagination } = require('../utils/pagination');

/**
 * Audit trail.
 *
 * Every entry records: who (userId, null = the system), what (action), on what
 * (entityType + entityId), a readable description, when (createdAt) and from
 * where (the request IP, taken from the request context automatically).
 *
 * APPEND-ONLY. Database triggers reject UPDATE and DELETE on activity_logs
 * (see migration activity_logs_append_only). There is deliberately no delete
 * endpoint, and nothing in the application sets the purge flag.
 *
 * TRANSACTIONS. Pass the transaction client when logging a change made inside
 * one, so the entry commits or rolls back with the change it describes. Outside
 * a transaction a logging failure is reported loudly but does not undo the
 * action it was describing (e.g. a login).
 */

/** Catalogue: action -> label + category. Unknown actions still display. */
const ACTIONS = {
  // clients
  CREATE_CLIENT: ['Client created', 'clients'],
  UPDATE_CLIENT: ['Client updated', 'clients'],
  CLIENT_STATUS_CHANGE: ['Client status changed', 'clients'],
  DELETE_CLIENT: ['Client deleted', 'clients'],
  // projects
  CREATE_PROJECT: ['Project created', 'projects'],
  UPDATE_PROJECT: ['Project updated', 'projects'],
  PROJECT_STATUS_CHANGE: ['Project status changed', 'projects'],
  UPDATE_PROJECT_TEAM: ['Project team changed', 'projects'],
  DELETE_PROJECT: ['Project deleted', 'projects'],
  // tasks
  CREATE_TASK: ['Task created', 'tasks'],
  UPDATE_TASK: ['Task updated', 'tasks'],
  TASK_ASSIGNED: ['Task assigned', 'tasks'],
  TASK_REASSIGNED: ['Task reassigned', 'tasks'],
  TASK_UNASSIGNED: ['Task unassigned', 'tasks'],
  TASK_STATUS_CHANGE: ['Task status changed', 'tasks'],
  TASK_PRIORITY_CHANGE: ['Task priority changed', 'tasks'],
  TASK_DEADLINE_CHANGE: ['Task deadline changed', 'tasks'],
  ADD_TASK_COMMENT: ['Task comment added', 'tasks'],
  DELETE_TASK: ['Task deleted', 'tasks'],
  PRODUCTION_TASK_CREATED: ['Production task created', 'tasks'],
  PRODUCTION_TASK_REASSIGNED: ['Production task reassigned', 'tasks'],
  // content
  CREATE_CONTENT: ['Content created', 'content'],
  UPDATE_CONTENT: ['Content updated', 'content'],
  DELETE_CONTENT: ['Content deleted', 'content'],
  CONTENT_SYNCED_FROM_SHEET: ['Content edited in Google Sheets', 'content'],
  CONTENT_SUBMIT_PLAN: ['Plan sent to client', 'content'],
  CONTENT_RECORD_PLAN_FEEDBACK: ['Plan feedback step', 'content'],
  CONTENT_ASSIGN_PRODUCTION: ['Production assigned', 'content'],
  CONTENT_SUBMIT_PRODUCTION: ['Production submitted', 'content'],
  CONTENT_SMM_REVIEW: ['SMM review step', 'content'],
  CONTENT_RECORD_FINAL_FEEDBACK: ['Final feedback step', 'content'],
  CONTENT_PUBLISH: ['Content published', 'content'],
  CONTENT_CANCEL: ['Content cancelled', 'content'],
  CLIENT_FEEDBACK_RECORDED: ['Client feedback recorded', 'content'],
  REVISION_REQUESTED: ['Revision requested', 'content'],
  APPROVAL_RECORDED: ['Approval recorded', 'content'],
  // communications
  CREATE_COMMUNICATION: ['Communication logged', 'communications'],
  UPDATE_COMMUNICATION: ['Communication updated', 'communications'],
  // employees & departments
  EMPLOYEE_CREATED: ['Employee created', 'employees'],
  EMPLOYEE_UPDATED: ['Employee updated', 'employees'],
  EMPLOYEE_ROLE_CHANGED: ['Employee role changed', 'employees'],
  EMPLOYEE_DEPARTMENT_CHANGED: ['Employee department changed', 'employees'],
  EMPLOYEE_PASSWORD_CHANGED: ['Employee password changed', 'employees'],
  EMPLOYEE_ACTIVATED: ['Employee activated', 'employees'],
  EMPLOYEE_DEACTIVATED: ['Employee deactivated', 'employees'],
  DEPARTMENT_CREATED: ['Department created', 'employees'],
  DEPARTMENT_UPDATED: ['Department updated', 'employees'],
  // attendance & access
  ATTENDANCE_LOGIN: ['Logged in', 'attendance'],
  ATTENDANCE_LOGOUT: ['Logged out', 'attendance'],
  ATTENDANCE_AUTO_CLOSED: ['Missed logout auto-closed', 'attendance'],
  ATTENDANCE_CORRECTED: ['Attendance corrected', 'attendance'],
  LOGIN_FAILED: ['Failed login', 'attendance'],
  // reports
  REPORT_EXPORTED: ['Report exported', 'reports'],
};

const CATEGORIES = ['clients', 'projects', 'tasks', 'content', 'communications', 'employees', 'attendance', 'reports'];

function actionsInCategory(category) {
  return Object.entries(ACTIONS).filter(([, [, c]]) => c === category).map(([a]) => a);
}

/**
 * Writes one activity log entry. `db` is a transaction client, or the prisma
 * client / null for a standalone entry.
 */
async function log(db, { userId, action, entityType, entityId, description }) {
  const data = {
    userId: userId ?? null,
    action,
    entityType: entityType ?? null,
    entityId: entityId ?? null,
    description: description ? truncate(String(description), 255) : null,
    ipAddress: requestContext.current().ip ?? null,
  };

  if (db && db !== prisma) {
    return db.activityLog.create({ data });
  }

  try {
    return await prisma.activityLog.create({ data });
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error(`[activity] FAILED to record ${action} for ${entityType}#${entityId}:`, err.message);
    return null;
  }
}

/** Writes several entries (same transaction semantics as log). */
async function logMany(db, entries) {
  for (const entry of entries) {
    // eslint-disable-next-line no-await-in-loop
    await log(db, entry);
  }
}

const SELECT = {
  id: true,
  action: true,
  entityType: true,
  entityId: true,
  description: true,
  ipAddress: true,
  createdAt: true,
  user: { select: { id: true, name: true, employeeCode: true } },
};

/** Used by the client and project detail pages for their "Activity" sections. */
async function listFor(entities, take = 20) {
  const or = entities
    .filter((e) => e.ids.length > 0)
    .map((e) => ({ entityType: e.type, entityId: { in: e.ids } }));

  if (or.length === 0) return [];

  return prisma.activityLog.findMany({
    where: { OR: or },
    select: SELECT,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take,
  });
}

/**
 * Where an entry's entity can be opened in the app. Content and communications
 * link to their list pages: content is never addressed by id in a URL.
 */
function linkFor(entityType, entityId) {
  if (!entityId) return null;
  switch (entityType) {
    case 'client': return `/clients/${entityId}`;
    case 'project': return `/projects/${entityId}`;
    case 'task': return `/tasks/${entityId}`;
    case 'user': return `/attendance/employees/${entityId}`;
    case 'attendance': return null;
    case 'content': return '/content';
    case 'communication': return '/communications';
    case 'department': return '/departments';
    default: return null;
  }
}

function shape(row) {
  const [label, category] = ACTIONS[row.action] || [row.action.replace(/_/g, ' ').toLowerCase(), 'other'];
  return { ...row, label, category, link: linkFor(row.entityType, row.entityId) };
}

/** Admin activity log search. */
async function search(query) {
  const paging = parsePaging(query, 50);
  const where = {};

  if (query.userId) where.userId = query.userId;
  if (query.system) where.userId = null;
  if (query.action) where.action = query.action;
  if (query.category) where.action = { in: actionsInCategory(query.category) };
  if (query.action && query.category && !actionsInCategory(query.category).includes(query.action)) {
    where.action = '__no_match__';
  }
  if (query.entityType) where.entityType = query.entityType;
  if (query.entityId) where.entityId = query.entityId;
  if (query.search) where.description = { contains: query.search };
  if (query.from || query.to) {
    where.createdAt = {};
    // Dates are calendar days in the business timezone (IST, UTC+05:30).
    if (query.from) where.createdAt.gte = new Date(`${query.from}T00:00:00+05:30`);
    if (query.to) where.createdAt.lt = new Date(new Date(`${query.to}T00:00:00+05:30`).getTime() + 86400000);
  }

  const [total, rows] = await prisma.$transaction([
    prisma.activityLog.count({ where }),
    prisma.activityLog.findMany({
      where,
      select: SELECT,
      orderBy: [{ createdAt: query.sortDir === 'asc' ? 'asc' : 'desc' }, { id: query.sortDir === 'asc' ? 'asc' : 'desc' }],
      skip: paging.skip,
      take: paging.take,
    }),
  ]);

  return { logs: rows.map(shape), pagination: buildPagination(paging, total, rows.length) };
}

async function getById(id) {
  const row = await prisma.activityLog.findUnique({ where: { id }, select: SELECT });
  if (!row) throw ApiError.notFound('Activity log entry not found');
  return shape(row);
}

async function options() {
  const [users, entityTypes] = await Promise.all([
    prisma.user.findMany({ select: { id: true, name: true, status: true }, orderBy: { name: 'asc' } }),
    prisma.activityLog.findMany({ distinct: ['entityType'], select: { entityType: true }, where: { entityType: { not: null } } }),
  ]);
  return {
    categories: CATEGORIES,
    actions: Object.entries(ACTIONS).map(([action, [label, category]]) => ({ action, label, category })),
    users,
    entityTypes: entityTypes.map((e) => e.entityType).sort(),
  };
}

function truncate(s, n) {
  return s.length > n ? `${s.slice(0, n - 3)}...` : s;
}

module.exports = { log, logMany, listFor, search, getById, options, ACTIONS, CATEGORIES };
