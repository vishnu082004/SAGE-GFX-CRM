const { isAdmin } = require('./access');

/**
 * Row-level visibility rules, in one place so list endpoints, detail endpoints,
 * and nested lists on the 360° pages cannot drift apart.
 *
 * Admins see everything (empty filter). An employee sees only what their work
 * connects them to:
 *
 *   task    — assigned to them, created by them, or in a project they belong to
 *   project — they are a member, or they hold a task in it
 *   client  — has a project they belong to, or a task assigned to them
 *
 * Out-of-scope records are reported as 404, not 403, so an employee cannot use
 * the API to discover which ids exist.
 */
function taskScope(user) {
  if (isAdmin(user)) return {};
  if (user.role?.name === 'department_manager') return user.department?.id ? { departmentId: user.department.id } : { id: -1 };
  return {
    OR: [
      { assigneeId: user.id },
      { createdById: user.id },
      { project: { members: { some: { userId: user.id } } } },
    ],
  };
}

function projectScope(user) {
  if (isAdmin(user)) return {};
  if (user.role?.name === 'department_manager') return user.department?.id ? { departmentId: user.department.id } : { id: -1 };
  return {
    OR: [
      { members: { some: { userId: user.id } } },
      { tasks: { some: { assigneeId: user.id } } },
    ],
  };
}

function clientScope(user) {
  if (isAdmin(user)) return {};
  if (user.role?.name === 'department_manager') return user.department?.id
    ? { OR: [{ projects: { some: { departmentId: user.department.id } } }, { tasks: { some: { departmentId: user.department.id } } }] }
    : { id: -1 };
  return {
    OR: [
      { projects: { some: { members: { some: { userId: user.id } } } } },
      { tasks: { some: { assigneeId: user.id } } },
    ],
  };
}

/** Combines a scope with other filters without one overwriting the other's OR. */
function withScope(scope, where) {
  if (!scope || Object.keys(scope).length === 0) return where;
  if (!where || Object.keys(where).length === 0) return scope;
  return { AND: [scope, where] };
}

module.exports = { taskScope, projectScope, clientScope, withScope };
