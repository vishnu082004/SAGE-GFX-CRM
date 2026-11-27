const bcrypt = require('bcryptjs');
const crypto = require('crypto');

const env = require('../config/env');
const { prisma } = require('../config/database');
const ApiError = require('../utils/ApiError');
const activity = require('./activity.service');

/**
 * `passwordHash` is deliberately absent. Every read path in this service goes
 * through this select, so a hash cannot reach a response by accident.
 */
const USER_SELECT = {
  id: true,
  employeeCode: true,
  name: true,
  username: true,
  email: true,
  mobile: true,
  designation: true,
  profileImage: true,
  joiningDate: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  role: { select: { id: true, name: true } },
  department: { select: { id: true, name: true } },
};

const MAX_PAGE_SIZE = 100;

async function list(query = {}) {
  const page = Math.max(1, query.page || 1);
  const limit = Math.min(MAX_PAGE_SIZE, Math.max(1, query.limit || 20));
  const skip = (page - 1) * limit;

  const where = buildListFilter(query);

  // One round trip for the page and its total, so the count always matches the
  // rows being returned.
  const [total, users] = await prisma.$transaction([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      select: USER_SELECT,
      orderBy: buildOrderBy(query),
      skip,
      take: limit,
    }),
  ]);

  return {
    users,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      hasPrev: page > 1,
      hasNext: skip + users.length < total,
    },
  };
}

async function listForActor(query = {}, actor) {
  if (actor?.role?.name !== 'department_manager') return list(query);
  if (!actor.department?.id) return { users: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 1, hasPrev: false, hasNext: false } };
  return list({ ...query, departmentId: actor.department.id });
}

function buildListFilter({ search, departmentId, roleId, status }) {
  const where = {};

  if (search) {
    // Free-text across the identifying columns an admin would actually type.
    where.OR = [
      { name: { contains: search } },
      { username: { contains: search } },
      { email: { contains: search } },
      { employeeCode: { contains: search } },
      { designation: { contains: search } },
    ];
  }

  // `departmentId=none` filters the employees who have not been assigned one
  // yet — a list an admin genuinely needs, and not expressible as a number.
  if (departmentId === 'none') where.departmentId = null;
  else if (departmentId !== undefined) where.departmentId = departmentId;

  if (roleId !== undefined) where.roleId = roleId;
  if (status) where.status = status;

  return where;
}

function buildOrderBy({ sortBy = 'name', sortDir = 'asc' }) {
  const allowed = ['name', 'username', 'email', 'employeeCode', 'joiningDate', 'createdAt', 'status'];
  const field = allowed.includes(sortBy) ? sortBy : 'name';
  return { [field]: sortDir === 'desc' ? 'desc' : 'asc' };
}

async function getById(id) {
  const user = await prisma.user.findUnique({ where: { id }, select: USER_SELECT });
  if (!user) throw ApiError.notFound('Employee not found');
  return user;
}

async function getByIdForActor(id, actor) {
  const user = await getById(id);
  if (actor?.role?.name === 'department_manager' && user.department?.id !== actor.department?.id) throw ApiError.notFound('Employee not found');
  return user;
}

async function create(data, actor) {
  await assertUniqueFields(data);
  await assertRoleExists(data.roleId);
  if (data.departmentId != null) await assertDepartmentExists(data.departmentId);

  const employeeCode = data.employeeCode || (await nextEmployeeCode());

  return prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: userCreateData(data, employeeCode, await bcrypt.hash(data.password, env.bcryptSaltRounds)),
      select: USER_SELECT,
    });
    await activity.log(tx, {
      userId: actor?.id,
      action: 'EMPLOYEE_CREATED',
      entityType: 'user',
      entityId: user.id,
      description: `Created ${user.role.name} ${user.name} (${user.username}${user.department ? `, ${user.department.name}` : ''})`,
    });
    return user;
  });
}

function userCreateData(data, employeeCode, passwordHash) {
  return {
    name: data.name,
    username: data.username,
    email: data.email,
    mobile: data.mobile ?? null,
    passwordHash,
    roleId: data.roleId,
    departmentId: data.departmentId ?? null,
    designation: data.designation ?? null,
    profileImage: data.profileImage ?? null,
    joiningDate: data.joiningDate ?? null,
    status: data.status ?? 'active',
    employeeCode,
  };
}

async function update(id, data, actor) {
  const existing = await getById(id);

  await assertUniqueFields(data, id);
  if (data.roleId !== undefined) {
    await assertRoleExists(data.roleId);
    await assertNotLastAdmin(existing, { newRoleId: data.roleId });
    assertNotSelfDemotion(existing, actor, data.roleId);
  }
  if (data.departmentId !== undefined && data.departmentId !== null) {
    await assertDepartmentExists(data.departmentId);
  }
  if (data.status !== undefined && data.status !== existing.status) {
    await assertStatusChangeAllowed(existing, data.status, actor);
  }

  const patch = {};
  for (const field of [
    'name',
    'username',
    'email',
    'mobile',
    'designation',
    'profileImage',
    'joiningDate',
    'status',
    'roleId',
    'departmentId',
    'employeeCode',
  ]) {
    if (data[field] !== undefined) patch[field] = data[field];
  }

  if (Object.keys(patch).length === 0) return existing;

  const user = await prisma.$transaction(async (tx) => {
    const updated = await tx.user.update({ where: { id }, data: patch, select: USER_SELECT });
    await activity.logMany(tx, employeeChangeEntries(existing, updated, false, actor));
    return updated;
  });

  if (existing.status === 'active' && user.status !== 'active') await signOutEverywhere(id, 'account deactivated');
  return user;
}

/**
 * Tokens are tied to attendance sessions, so closing the sessions revokes
 * every token the user holds: a stolen token stops working after a password
 * reset, and reactivating an account does not bring old tokens back.
 */
async function signOutEverywhere(userId, reason) {
  // Required here, not at the top, to keep the service modules free of a load cycle.
  const attendance = require('./attendance.service');
  await attendance.endUserSessions(userId, reason);
}

async function setStatus(id, status, actor) {
  const existing = await getById(id);
  if (existing.status === status) return existing;

  await assertStatusChangeAllowed(existing, status, actor);

  const user = await prisma.$transaction(async (tx) => {
    const updated = await tx.user.update({ where: { id }, data: { status }, select: USER_SELECT });
    await activity.logMany(tx, employeeChangeEntries(existing, updated, false, actor));
    return updated;
  });

  if (status !== 'active') await signOutEverywhere(id, 'account deactivated');
  return user;
}

/**
 * Role, department, status and password changes get their own actions; other
 * profile fields are listed together. Values are never logged for passwords.
 */
function employeeChangeEntries(before, after, passwordChanged, actor) {
  const entry = (action, description) => ({ userId: actor?.id, action, entityType: 'user', entityId: after.id, description });
  const who = `${after.name} (${after.username})`;
  const entries = [];

  if (before.role.id !== after.role.id) {
    entries.push(entry('EMPLOYEE_ROLE_CHANGED', `${who} role: ${before.role.name} → ${after.role.name}`));
  }
  if ((before.department?.id ?? null) !== (after.department?.id ?? null)) {
    entries.push(entry('EMPLOYEE_DEPARTMENT_CHANGED', `${who} department: ${before.department?.name ?? 'none'} → ${after.department?.name ?? 'none'}`));
  }
  if (before.status !== after.status) {
    entries.push(entry(after.status === 'active' ? 'EMPLOYEE_ACTIVATED' : 'EMPLOYEE_DEACTIVATED', `${who} ${after.status === 'active' ? 'activated' : 'deactivated'}`));
  }
  if (passwordChanged) {
    entries.push(entry('EMPLOYEE_PASSWORD_CHANGED', `Password changed for ${who}`));
  }

  const profileFields = ['name', 'username', 'email', 'mobile', 'designation', 'profileImage', 'employeeCode'];
  const changed = profileFields.filter((f) => (before[f] ?? null) !== (after[f] ?? null));
  if (String(before.joiningDate ?? '') !== String(after.joiningDate ?? '')) changed.push('joiningDate');
  if (changed.length) {
    entries.push(entry('EMPLOYEE_UPDATED', `${who} updated: ${changed.join(', ')}`));
  }
  return entries;
}

function makeCredentialToken() {
  const token = crypto.randomBytes(32).toString('base64url');
  return { token, tokenHash: crypto.createHash('sha256').update(token).digest('hex') };
}

async function invite(data, actor) {
  await assertUniqueFields({ email: data.email });
  await assertRoleExists(data.roleId);
  if (data.departmentId != null) await assertDepartmentExists(data.departmentId);
  const role = await prisma.role.findUnique({ where: { id: data.roleId }, select: { name: true } });
  if (role.name === 'admin') throw ApiError.badRequest('Use the protected administrator provisioning process to add another admin');
  const employeeCode = data.employeeCode || (await nextEmployeeCode());
  const usernameBase = data.email.split('@')[0].replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 42) || 'employee';
  let username = usernameBase;
  for (let suffix = 1; await prisma.user.findUnique({ where: { username }, select: { id: true } }); suffix += 1) username = `${usernameBase.slice(0, 45)}${suffix}`;
  const passwordHash = await bcrypt.hash(crypto.randomBytes(48).toString('hex'), env.bcryptSaltRounds);
  const { token, tokenHash } = makeCredentialToken();
  const expiresAt = new Date(Date.now() + 7 * 86400000);
  const user = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({ data: { name: data.name, username, email: data.email, roleId: data.roleId, departmentId: data.departmentId ?? null, designation: data.designation ?? null, employeeCode, status: 'inactive', passwordHash }, select: USER_SELECT });
    await tx.accountCredentialToken.create({ data: { userId: created.id, tokenHash, purpose: 'invitation', expiresAt } });
    await activity.log(tx, { userId: actor?.id, action: 'EMPLOYEE_INVITED', entityType: 'user', entityId: created.id, description: `Invited ${created.name} (${created.email})` });
    return created;
  });
  return { user, setupToken: token, expiresAt: expiresAt.toISOString() };
}

async function issuePasswordReset(id, actor) {
  const user = await getById(id);
  const { token, tokenHash } = makeCredentialToken();
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
  await prisma.$transaction(async (tx) => {
    await tx.accountCredentialToken.updateMany({ where: { userId: id, purpose: 'password_reset', consumedAt: null }, data: { consumedAt: new Date() } });
    await tx.accountCredentialToken.create({ data: { userId: id, tokenHash, purpose: 'password_reset', expiresAt } });
    await activity.log(tx, { userId: actor?.id, action: 'EMPLOYEE_PASSWORD_RESET_ISSUED', entityType: 'user', entityId: id, description: `Password reset link issued for ${user.name}` });
  });
  return { resetToken: token, expiresAt: expiresAt.toISOString() };
}

async function completeCredentialSetup({ token, password, purpose }) {
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const credential = await prisma.accountCredentialToken.findUnique({ where: { tokenHash } });
  if (!credential || credential.purpose !== purpose || credential.consumedAt || credential.expiresAt <= new Date()) throw ApiError.badRequest('This link is invalid or has expired', 'CREDENTIAL_TOKEN_INVALID');
  const passwordHash = await bcrypt.hash(password, env.bcryptSaltRounds);
  await prisma.$transaction(async (tx) => {
    const consumed = await tx.accountCredentialToken.updateMany({ where: { id: credential.id, consumedAt: null, expiresAt: { gt: new Date() } }, data: { consumedAt: new Date() } });
    if (consumed.count !== 1) throw ApiError.badRequest('This link is invalid or has expired', 'CREDENTIAL_TOKEN_INVALID');
    await tx.user.update({ where: { id: credential.userId }, data: { passwordHash, ...(purpose === 'invitation' ? { status: 'active' } : {}) } });
    await activity.log(tx, { userId: credential.userId, action: purpose === 'invitation' ? 'EMPLOYEE_ACTIVATED' : 'EMPLOYEE_PASSWORD_CHANGED', entityType: 'user', entityId: credential.userId, description: purpose === 'invitation' ? 'Invitation accepted and account activated' : 'Password reset completed' });
  });
  await signOutEverywhere(credential.userId, 'password credentials changed');
  return { success: true };
}

// --- guards ---------------------------------------------------------------

/**
 * An admin deactivating their own account would immediately lock themselves
 * out (authenticate rejects inactive users on the next request).
 */
async function assertStatusChangeAllowed(existing, status, actor) {
  if (status !== 'inactive') return;

  if (actor && actor.id === existing.id) {
    throw ApiError.badRequest(
      'You cannot deactivate your own account',
      'CANNOT_DEACTIVATE_SELF'
    );
  }

  await assertNotLastAdmin(existing, { deactivating: true });
}

/**
 * Deactivating or demoting the only remaining active admin would leave the
 * system with nobody able to administer it.
 */
async function assertNotLastAdmin(existing, { deactivating = false, newRoleId = null } = {}) {
  if (existing.role.name !== 'admin' || existing.status !== 'active') return;

  // Changing to a different role, or deactivating — either way this admin stops
  // counting. Staying admin is not a problem.
  if (!deactivating && newRoleId === existing.role.id) return;

  const activeAdmins = await prisma.user.count({
    where: { status: 'active', role: { name: 'admin' } },
  });

  if (activeAdmins <= 1) {
    throw ApiError.badRequest(
      'This is the last active admin — assign another admin first',
      'LAST_ACTIVE_ADMIN'
    );
  }
}

/** Blocks the "I removed my own admin rights" foot-gun. */
function assertNotSelfDemotion(existing, actor, newRoleId) {
  if (actor && actor.id === existing.id && newRoleId !== existing.role.id) {
    throw ApiError.badRequest('You cannot change your own role', 'CANNOT_CHANGE_OWN_ROLE');
  }
}

async function assertUniqueFields(data, exceptId = null) {
  const checks = [
    ['username', data.username, 'Username'],
    ['email', data.email, 'Email'],
    ['employeeCode', data.employeeCode, 'Employee code'],
  ];

  for (const [field, value, label] of checks) {
    if (value === undefined || value === null || value === '') continue;

    const found = await prisma.user.findUnique({
      where: { [field]: value },
      select: { id: true },
    });

    if (found && found.id !== exceptId) {
      throw ApiError.badRequest(`${label} "${value}" is already taken`, 'DUPLICATE_FIELD');
    }
  }
}

async function assertRoleExists(roleId) {
  const role = await prisma.role.findUnique({ where: { id: roleId }, select: { id: true } });
  if (!role) throw ApiError.badRequest('Selected role does not exist', 'INVALID_ROLE');
}

async function assertDepartmentExists(departmentId) {
  const dept = await prisma.department.findUnique({
    where: { id: departmentId },
    select: { id: true },
  });
  if (!dept) throw ApiError.badRequest('Selected department does not exist', 'INVALID_DEPARTMENT');
}

/**
 * Sequential EMPnnn code derived from the highest existing one, so codes stay
 * readable and do not collide with manually entered values.
 */
async function nextEmployeeCode() {
  const last = await prisma.user.findFirst({
    where: { employeeCode: { startsWith: 'EMP' } },
    orderBy: { employeeCode: 'desc' },
    select: { employeeCode: true },
  });

  const lastNumber = last ? parseInt(last.employeeCode.slice(3), 10) : 0;
  const next = (Number.isNaN(lastNumber) ? 0 : lastNumber) + 1;
  return `EMP${String(next).padStart(3, '0')}`;
}

/** Active employees as id/name pairs for assignment dropdowns (no pagination cap). */
async function options() {
  return prisma.user.findMany({
    where: { status: 'active' },
    select: {
      id: true,
      name: true,
      designation: true,
      department: { select: { id: true, name: true } },
    },
    orderBy: { name: 'asc' },
  });
}

async function listRoles() {
  return prisma.role.findMany({
    select: { id: true, name: true, description: true },
    orderBy: { name: 'asc' },
  });
}

module.exports = { list, listForActor, getById, getByIdForActor, create, update, setStatus, listRoles, options, invite, issuePasswordReset, completeCredentialSetup, USER_SELECT };
