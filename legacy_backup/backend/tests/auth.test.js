/**
 * Phase 3 auth acceptance tests — run against the live API over HTTP.
 * Creates two temporary users (employee + inactive), then removes them.
 */
const { PrismaClient } = require('@prisma/client');
const { purgeActivityLogs } = require('./support/purgeActivity');
const bcrypt = require('bcryptjs');

const BASE = 'http://localhost:5000/api';
const prisma = new PrismaClient();

let passed = 0;
let failed = 0;
const ok = (m) => { passed++; console.log('  PASS -', m); };
const bad = (m, extra) => { failed++; console.log('  FAIL -', m, extra ? '::' + JSON.stringify(extra) : ''); };

async function call(method, path, { token, body } = {}) {
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  let json = null;
  try { json = await res.json(); } catch { /* non-JSON */ }
  return { status: res.status, body: json };
}

const EMP = { username: 'zz_emp_test', email: 'zz_emp@sage.local', password: 'EmpPass@123' };
const INACTIVE = { username: 'zz_inactive_test', email: 'zz_inactive@sage.local', password: 'InactivePass@123' };
const ADMIN = { identifier: process.env.SEED_ADMIN_USERNAME || 'admin', password: process.env.SEED_ADMIN_PASSWORD };

async function setup() {
  const empRole = await prisma.role.findUniqueOrThrow({ where: { name: 'employee' } });
  for (const [u, status] of [[EMP, 'active'], [INACTIVE, 'inactive']]) {
    await prisma.user.deleteMany({ where: { username: u.username } });
    await prisma.user.create({
      data: {
        name: u.username, username: u.username, email: u.email,
        passwordHash: await bcrypt.hash(u.password, 12),
        roleId: empRole.id, status,
      },
    });
  }
}

async function cleanup() {
  await prisma.user.deleteMany({ where: { username: { in: [EMP.username, INACTIVE.username] } } });
  await purgeActivityLogs(prisma, { where: { OR: [{ description: { contains: EMP.username } }, { description: { contains: INACTIVE.username } }] } });
}

(async () => {
  await setup();
  let adminToken = null;
  let empToken = null;

  console.log('\n[1] Valid admin login');
  {
    const r = await call('POST', '/auth/login', { body: ADMIN });
    if (r.status === 200 && r.body?.data?.token && r.body.data.user.role.name === 'admin') {
      adminToken = r.body.data.token;
      ok('admin logged in, role=admin, token issued');
    } else bad('admin login', r);
    if (r.body?.data?.user && ('passwordHash' in r.body.data.user || 'password' in r.body.data.user)) {
      bad('password hash leaked in login response');
    } else ok('no password/hash field in the response payload');
  }

  console.log('\n[2] Valid employee login');
  {
    const r = await call('POST', '/auth/login', { body: { identifier: EMP.username, password: EMP.password } });
    if (r.status === 200 && r.body?.data?.token && r.body.data.user.role.name === 'employee') {
      empToken = r.body.data.token;
      ok('employee logged in, role=employee');
    } else bad('employee login', r);
  }
  // Login by email should work too (identifier accepts either).
  {
    const r = await call('POST', '/auth/login', { body: { identifier: EMP.email, password: EMP.password } });
    r.status === 200 ? ok('login by email also works') : bad('login by email', r);
  }

  console.log('\n[3] Invalid password');
  {
    const r = await call('POST', '/auth/login', { body: { identifier: EMP.username, password: 'WrongPassword!' } });
    r.status === 401 ? ok(`rejected with 401: "${r.body.message}"`) : bad('invalid password should be 401', r);
  }

  console.log('\n[4] Invalid user');
  {
    const r = await call('POST', '/auth/login', { body: { identifier: 'zz_no_such_user', password: 'whatever123' } });
    r.status === 401 ? ok(`rejected with 401: "${r.body.message}"`) : bad('unknown user should be 401', r);
    const wrongPw = await call('POST', '/auth/login', { body: { identifier: EMP.username, password: 'WrongPassword!' } });
    r.body?.message === wrongPw.body?.message
      ? ok('same message for unknown user and wrong password (no account enumeration)')
      : bad('error messages differ, allowing user enumeration', { unknown: r.body?.message, wrong: wrongPw.body?.message });
  }

  console.log('\n[5] Logout');
  {
    const r = await call('POST', '/auth/logout', { token: empToken });
    r.status === 200 ? ok('logout returned 200') : bad('logout', r);
    const noTok = await call('POST', '/auth/logout');
    noTok.status === 401 ? ok('logout without a token is rejected (401)') : bad('unauthenticated logout', noTok);

    // Logout ends the token's session server-side, so the same token is dead.
    const reuse = await call('GET', '/auth/me', { token: empToken });
    reuse.status === 401 && reuse.body?.code === 'SESSION_ENDED'
      ? ok('the logged-out token is rejected afterwards (401 SESSION_ENDED)')
      : bad('logged-out token still works', reuse);

    const again = await call('POST', '/auth/login', { body: { identifier: EMP.username, password: EMP.password } });
    empToken = again.body?.data?.token;
    empToken ? ok('logging in again issues a working token') : bad('re-login after logout', again);
  }

  console.log('\n[6] Protected API without authentication');
  {
    const r = await call('GET', '/auth/me');
    r.status === 401 ? ok('GET /auth/me with no token -> 401') : bad('missing token', r);
    const garbage = await call('GET', '/auth/me', { token: 'not.a.real.token' });
    garbage.status === 401 ? ok('malformed token -> 401') : bad('malformed token', garbage);
    const forged = await call('GET', '/auth/me', {
      token: require('jsonwebtoken').sign({ sub: 1, role: 'admin' }, 'wrong-secret', { issuer: 'sage-crm' }),
    });
    forged.status === 401 ? ok('token signed with the wrong secret -> 401') : bad('forged token accepted!', forged);
  }

  console.log('\n[7] Employee accessing an admin endpoint');
  {
    const r = await call('GET', '/auth/admin-check', { token: empToken });
    r.status === 403 ? ok(`employee blocked with 403: "${r.body.message}"`) : bad('employee reached admin endpoint', r);
    const a = await call('GET', '/auth/admin-check', { token: adminToken });
    a.status === 200 ? ok('admin allowed through the same endpoint (200)') : bad('admin blocked', a);
  }

  console.log('\n[8] Inactive user login');
  {
    const r = await call('POST', '/auth/login', { body: { identifier: INACTIVE.username, password: INACTIVE.password } });
    r.status === 403 && r.body?.code === 'ACCOUNT_INACTIVE'
      ? ok(`inactive account blocked with 403: "${r.body.message}"`)
      : bad('inactive user login', r);
  }

  console.log('\n[9] Deactivation takes effect on an already-issued token');
  {
    const login = await call('POST', '/auth/login', { body: { identifier: EMP.username, password: EMP.password } });
    const tok = login.body?.data?.token;
    const before = await call('GET', '/auth/me', { token: tok });
    await prisma.user.update({ where: { username: EMP.username }, data: { status: 'inactive' } });
    const after = await call('GET', '/auth/me', { token: tok });
    before.status === 200 && after.status === 403
      ? ok('existing token stops working once the account is deactivated')
      : bad('deactivation not enforced on existing token', { before: before.status, after: after.status });
    await prisma.user.update({ where: { username: EMP.username }, data: { status: 'active' } });
  }

  console.log('\n[10] Token expiry is enforced');
  {
    const jwt = require('jsonwebtoken');
    const expired = jwt.sign({ sub: 1, role: 'admin' }, process.env.JWT_SECRET, { issuer: 'sage-crm', expiresIn: '-10s' });
    const r = await call('GET', '/auth/me', { token: expired });
    r.status === 401 && r.body?.code === 'TOKEN_EXPIRED'
      ? ok('expired token -> 401 TOKEN_EXPIRED')
      : bad('expired token', r);
  }

  console.log('\n[11] Validation and storage');
  {
    const r = await call('POST', '/auth/login', { body: { identifier: '' } });
    r.status === 400 ? ok(`empty credentials -> 400: "${r.body.message}"`) : bad('validation', r);
    const stored = await prisma.user.findUnique({ where: { username: EMP.username }, select: { passwordHash: true } });
    stored.passwordHash !== EMP.password && stored.passwordHash.startsWith('$2')
      ? ok('password stored as a bcrypt hash, not plain text')
      : bad('password not hashed', { stored: stored.passwordHash });
  }

  await cleanup();
  console.log(`\n================  ${passed} passed, ${failed} failed  ================\n`);
  if (failed) process.exitCode = 1;
})().catch(async (e) => {
  console.error('UNEXPECTED:', e);
  process.exitCode = 1;
  await cleanup().catch(() => {});
}).finally(() => prisma.$disconnect());
