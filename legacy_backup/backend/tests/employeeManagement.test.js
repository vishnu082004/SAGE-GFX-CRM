// Isolated employee account lifecycle checks. All Prisma calls use in-memory
// objects: this suite never creates or changes a real CRM employee.
const assert = require('assert/strict');
const bcrypt = require('bcryptjs');

const users = [];
const credentials = [];
let observedUsersWhere;
const roleRows = [
  { id: 1, name: 'admin' },
  { id: 2, name: 'department_manager' },
  { id: 3, name: 'employee' },
];
const departments = [{ id: 10, name: 'SEO' }, { id: 11, name: 'Design' }];

function selected(user) {
  if (!user) return null;
  const { passwordHash: _passwordHash, ...safeUser } = user;
  const role = roleRows.find((r) => r.id === user.roleId);
  const department = departments.find((d) => d.id === user.departmentId) || null;
  return { ...safeUser, role: role && { ...role }, department: department && { ...department } };
}

const prisma = {
  role: { findUnique: async ({ where }) => roleRows.find((r) => r.id === where.id || r.name === where.name) || null },
  department: { findUnique: async ({ where }) => departments.find((d) => d.id === where.id) || null },
  user: {
    findUnique: async ({ where }) => {
      if (where.id) return selected(users.find((u) => u.id === where.id));
      return selected(users.find((u) => u.username === where.username || u.email === where.email));
    },
    findFirst: async ({ where }) => {
      if (where.OR) {
        const user = users.find((u) => where.OR.some((key) => u[Object.keys(key)[0]] === Object.values(key)[0]));
        return user ? { ...selected(user), passwordHash: user.passwordHash } : null;
      }
      return users.filter((u) => String(u.employeeCode || '').startsWith('EMP')).sort((a, b) => b.employeeCode.localeCompare(a.employeeCode))[0] || null;
    },
    findMany: async ({ where = {} }) => {
      observedUsersWhere = where;
      return users.filter((u) => Object.entries(where).every(([key, value]) => u[key] === value)).map(selected);
    },
    count: async ({ where = {} } = {}) => users.filter((u) => Object.entries(where).every(([key, value]) => u[key] === value)).length,
    create: async ({ data }) => {
      const user = { id: users.length + 1, ...data, createdAt: new Date(), updatedAt: new Date() };
      users.push(user);
      return selected(user);
    },
    update: async ({ where, data }) => {
      const user = users.find((u) => u.id === where.id);
      Object.assign(user, data, { updatedAt: new Date() });
      return selected(user);
    },
    updateMany: async ({ where, data }) => {
      const found = users.filter((u) => u.id === where.id);
      found.forEach((u) => Object.assign(u, data));
      return { count: found.length };
    },
  },
  accountCredentialToken: {
    create: async ({ data }) => { const row = { id: credentials.length + 1, ...data, consumedAt: null }; credentials.push(row); return row; },
    findUnique: async ({ where }) => credentials.find((c) => c.tokenHash === where.tokenHash) || null,
    updateMany: async ({ where, data }) => {
      const found = credentials.filter((c) => (!where.userId || c.userId === where.userId) && (!where.purpose || c.purpose === where.purpose) && !c.consumedAt && (!where.id || c.id === where.id) && (!where.expiresAt || c.expiresAt > where.expiresAt.gt));
      found.forEach((c) => Object.assign(c, data));
      return { count: found.length };
    },
  },
  $transaction: async (arg) => (typeof arg === 'function' ? arg(prisma) : Promise.all(arg)),
};

function mockModule(request, exports) {
  const path = require.resolve(request);
  require.cache[path] = { id: path, filename: path, loaded: true, exports };
}

mockModule('../src/config/database', { prisma });
mockModule('../src/services/activity.service', { log: async () => {}, logMany: async () => {} });
mockModule('../src/services/attendance.service', {
  openSession: async () => ({ id: 900 }),
  endUserSessions: async () => {},
  assertSessionActive: async () => {},
});

const userService = require('../src/services/user.service');
const authService = require('../src/services/auth.service');
const scopes = require('../src/utils/scopes');
const { authorize } = require('../src/middleware/auth');
const contentService = require('../src/services/content.service');

async function main() {
  const invitation = await userService.invite({ name: 'Test Employee', email: 'test.employee@example.invalid', roleId: 3, departmentId: 10, designation: 'Designer' }, { id: 99 });
  assert.equal(invitation.user.status, 'inactive');
  assert.equal('passwordHash' in invitation.user, false);
  assert.ok(invitation.setupToken);
  assert.equal(credentials[0].tokenHash === invitation.setupToken, false);
  assert.equal(credentials[0].purpose, 'invitation');

  await assert.rejects(() => userService.invite({ name: 'Duplicate', email: 'test.employee@example.invalid', roleId: 3, departmentId: 10 }, { id: 99 }), /already taken/i);

  await userService.completeCredentialSetup({ token: invitation.setupToken, purpose: 'invitation', password: 'InitialStrongPassword1!' });
  const employeeLogin = await authService.login({ identifier: invitation.user.email, password: 'InitialStrongPassword1!' });
  assert.equal(employeeLogin.user.status, 'active');
  assert.equal('passwordHash' in employeeLogin.user, false);
  await assert.rejects(() => userService.completeCredentialSetup({ token: invitation.setupToken, purpose: 'invitation', password: 'AnotherStrongPassword1!' }), /invalid or has expired/i);

  const manager = { id: 50, role: { name: 'department_manager' }, department: { id: 10, name: 'SEO' } };
  const managerInvitation = await userService.invite({ name: 'Test Manager', email: 'test.manager@example.invalid', roleId: 2, departmentId: 10 }, { id: 99 });
  await userService.completeCredentialSetup({ token: managerInvitation.setupToken, purpose: 'invitation', password: 'ManagerStrongPassword1!' });
  const managerLogin = await authService.login({ identifier: managerInvitation.user.email, password: 'ManagerStrongPassword1!' });
  assert.equal(managerLogin.user.role.name, 'department_manager');
  const managerList = await userService.listForActor({ departmentId: 11, limit: 100 }, manager);
  assert.equal(observedUsersWhere.departmentId, 10, 'manager cannot override the department filter');
  assert.ok(managerList.users.every((u) => u.department?.id === 10));
  await assert.rejects(() => userService.getByIdForActor(invitation.user.id, { ...manager, department: { id: 11, name: 'Design' } }), (err) => err.status === 404);

  const employee = { id: invitation.user.id, role: { name: 'employee' }, department: { id: 10 } };
  assert.deepEqual(scopes.taskScope(employee).OR[0], { assigneeId: employee.id });
  assert.deepEqual(scopes.taskScope(manager), { departmentId: 10 });
  assert.equal(contentService.canSee(manager, { department: 'SEO' }), true);
  assert.equal(contentService.canSee(manager, { department: 'Design' }), false);
  assert.equal(contentService.canSee(employee, { assignedToId: employee.id, designerId: null }), true);
  assert.equal(contentService.canSee(employee, { assignedToId: 300, designerId: 301 }), false);
  let denied;
  authorize('admin')({ user: manager }, {}, (err) => { denied = err; });
  assert.equal(denied?.status, 403, 'manager cannot use Admin-only endpoints');
  denied = null;
  authorize('admin', 'department_manager')({ user: employee }, {}, (err) => { denied = err; });
  assert.equal(denied?.status, 403, 'employee cannot access employee management endpoints');

  const reset = await userService.issuePasswordReset(invitation.user.id, { id: 99 });
  assert.equal(credentials.at(-1).purpose, 'password_reset');
  await userService.completeCredentialSetup({ token: reset.resetToken, purpose: 'password_reset', password: 'ResetStrongPassword2!' });
  const resetLogin = await authService.login({ identifier: invitation.user.email, password: 'ResetStrongPassword2!' });
  assert.equal(resetLogin.user.id, invitation.user.id);

  await userService.setStatus(invitation.user.id, 'inactive', { id: 99 });
  await assert.rejects(() => authService.login({ identifier: invitation.user.email, password: 'ResetStrongPassword2!' }), (err) => err.code === 'ACCOUNT_INACTIVE');
  console.log('Employee management isolated integration checks passed.');
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
