/** Phase 4 acceptance tests — departments + employee management, over HTTP. */
const { PrismaClient } = require('@prisma/client');
const { purgeActivityLogs } = require('./support/purgeActivity');

const BASE = 'http://localhost:5000/api';
const prisma = new PrismaClient();

let passed = 0;
let failed = 0;
const ok = (m) => { passed++; console.log('  PASS -', m); };
const bad = (m, extra) => { failed++; console.log('  FAIL -', m, extra ? ':: ' + JSON.stringify(extra).slice(0, 300) : ''); };

async function call(method, path, { token, body } = {}) {
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  let json = null;
  try { json = await res.json(); } catch { /* ignore */ }
  return { status: res.status, body: json };
}

const CREATED = [];
const PREFIX = 'zz4_';

async function cleanup() {
  await prisma.user.deleteMany({ where: { username: { startsWith: PREFIX } } });
  await prisma.department.deleteMany({ where: { name: { startsWith: 'ZZ4 ' } } });
  await purgeActivityLogs(prisma, { where: { OR: [{ description: { contains: 'ZZ4' } }, { description: { contains: PREFIX } }] } });
}

(async () => {
  await cleanup();

  // --- sign in as admin -----------------------------------------------------
  const adminLogin = await call('POST', '/auth/login', {
    body: { identifier: process.env.SEED_ADMIN_USERNAME || 'admin', password: process.env.SEED_ADMIN_PASSWORD },
  });
  const adminToken = adminLogin.body?.data?.token;
  if (!adminToken) { console.error('cannot log in as admin', adminLogin); process.exit(1); }
  const adminId = adminLogin.body.data.user.id;

  const roles = await call('GET', '/users/roles', { token: adminToken });
  const employeeRole = roles.body.data.roles.find((r) => r.name === 'employee');
  const adminRole = roles.body.data.roles.find((r) => r.name === 'admin');

  console.log('\n[1] Departments — admin create / edit');
  let deptId;
  {
    const r = await call('POST', '/departments', { token: adminToken, body: { name: 'ZZ4 Test Dept', description: 'created by test' } });
    if (r.status === 201 && r.body.data.department.id) { deptId = r.body.data.department.id; ok('admin created a department (201)'); }
    else bad('create department', r);

    const dup = await call('POST', '/departments', { token: adminToken, body: { name: 'ZZ4 Test Dept' } });
    dup.status === 400 ? ok(`duplicate name rejected: "${dup.body.message}"`) : bad('duplicate department allowed', dup);

    const upd = await call('PUT', `/departments/${deptId}`, { token: adminToken, body: { name: 'ZZ4 Renamed Dept', description: 'edited' } });
    upd.status === 200 && upd.body.data.department.name === 'ZZ4 Renamed Dept' ? ok('admin edited a department') : bad('edit department', upd);

    const list = await call('GET', '/departments', { token: adminToken });
    const found = list.body.data.departments.find((d) => d.id === deptId);
    found && typeof found.employeeCount === 'number' ? ok(`department list returns employeeCount (${list.body.data.departments.length} departments)`) : bad('department list', list);

    const short = await call('POST', '/departments', { token: adminToken, body: { name: 'X' } });
    short.status === 400 ? ok('validation rejects a 1-character name') : bad('name validation', short);

    const missing = await call('GET', '/departments/999999', { token: adminToken });
    missing.status === 404 ? ok('unknown department id -> 404') : bad('404 handling', missing);
  }

  console.log('\n[2] Create employee — all fields');
  let empId;
  let empToken;
  {
    const payload = {
      name: 'ZZ4 Employee One', username: PREFIX + 'emp1', email: 'zz4_emp1@sage.local',
      password: 'EmpPass@123', mobile: '+91 98765 43210', designation: 'Senior Designer',
      roleId: employeeRole.id, departmentId: deptId, joiningDate: '2026-01-15',
      profileImage: 'https://cdn.example.com/a.png', status: 'active',
    };
    const r = await call('POST', '/users', { token: adminToken, body: payload });
    if (r.status === 201) {
      empId = r.body.data.user.id;
      CREATED.push(empId);
      const u = r.body.data.user;
      const allSet = u.name === payload.name && u.mobile === payload.mobile && u.designation === payload.designation
        && u.department.id === deptId && u.role.name === 'employee' && u.profileImage === payload.profileImage
        && u.joiningDate?.startsWith('2026-01-15') && u.status === 'active';
      allSet ? ok('employee created with every field persisted') : bad('field persistence', u);
      u.employeeCode ? ok(`employee code auto-generated: ${u.employeeCode}`) : bad('no employee code generated', u);
      !('passwordHash' in u) && !('password' in u) ? ok('no password/hash in the response') : bad('password leaked', u);
    } else bad('create employee', r);

    const login = await call('POST', '/auth/login', { body: { identifier: PREFIX + 'emp1', password: 'EmpPass@123' } });
    if (login.status === 200) { empToken = login.body.data.token; ok('the created employee can log in'); }
    else bad('created employee cannot log in', login);
  }

  console.log('\n[3] Create validation');
  {
    const cases = [
      ['duplicate username', { name: 'Dup', username: PREFIX + 'emp1', email: 'other1@sage.local', password: 'Pass@1234', roleId: employeeRole.id }],
      ['duplicate email', { name: 'Dup', username: PREFIX + 'other', email: 'zz4_emp1@sage.local', password: 'Pass@1234', roleId: employeeRole.id }],
      ['invalid email', { name: 'Bad', username: PREFIX + 'bad1', email: 'not-an-email', password: 'Pass@1234', roleId: employeeRole.id }],
      ['short password', { name: 'Bad', username: PREFIX + 'bad2', email: 'bad2@sage.local', password: 'short', roleId: employeeRole.id }],
      ['username with spaces', { name: 'Bad', username: 'bad user', email: 'bad3@sage.local', password: 'Pass@1234', roleId: employeeRole.id }],
      ['non-existent role', { name: 'Bad', username: PREFIX + 'bad4', email: 'bad4@sage.local', password: 'Pass@1234', roleId: 99999 }],
      ['non-existent department', { name: 'Bad', username: PREFIX + 'bad5', email: 'bad5@sage.local', password: 'Pass@1234', roleId: employeeRole.id, departmentId: 99999 }],
      ['javascript: profile image', { name: 'Bad', username: PREFIX + 'bad6', email: 'bad6@sage.local', password: 'Pass@1234', roleId: employeeRole.id, profileImage: 'javascript:alert(1)' }],
      ['missing name', { username: PREFIX + 'bad7', email: 'bad7@sage.local', password: 'Pass@1234', roleId: employeeRole.id }],
    ];
    for (const [label, body] of cases) {
      const r = await call('POST', '/users', { token: adminToken, body });
      r.status === 400 ? ok(`${label} -> 400`) : bad(`${label} was accepted`, r);
    }
  }

  console.log('\n[4] Edit employee / assign department + role');
  {
    const r = await call('PUT', `/users/${empId}`, { token: adminToken, body: { designation: 'Lead Designer', mobile: '' } });
    r.status === 200 && r.body.data.user.designation === 'Lead Designer' && r.body.data.user.mobile === null
      ? ok('edited designation; blank mobile stored as null') : bad('edit employee', r);

    const noDept = await call('PUT', `/users/${empId}`, { token: adminToken, body: { departmentId: null } });
    noDept.body?.data?.user?.department === null ? ok('department can be unassigned (null)') : bad('unassign department', noDept);

    const reassign = await call('PUT', `/users/${empId}`, { token: adminToken, body: { departmentId: deptId } });
    reassign.body?.data?.user?.department?.id === deptId ? ok('department reassigned') : bad('reassign department', reassign);

    // Password change through edit must actually take effect.
    await call('PUT', `/users/${empId}`, { token: adminToken, body: { password: 'Changed@456' } });
    const oldPw = await call('POST', '/auth/login', { body: { identifier: PREFIX + 'emp1', password: 'EmpPass@123' } });
    const newPw = await call('POST', '/auth/login', { body: { identifier: PREFIX + 'emp1', password: 'Changed@456' } });
    oldPw.status === 401 && newPw.status === 200 ? ok('password change via edit takes effect') : bad('password edit', { old: oldPw.status, new: newPw.status });

    // Omitting password must not wipe it.
    await call('PUT', `/users/${empId}`, { token: adminToken, body: { designation: 'Designer' } });
    const stillWorks = await call('POST', '/auth/login', { body: { identifier: PREFIX + 'emp1', password: 'Changed@456' } });
    stillWorks.status === 200 ? ok('editing without a password field leaves the password intact') : bad('password wiped by edit', stillWorks);
    empToken = stillWorks.body?.data?.token || empToken;
  }

  console.log('\n[5] Activate / deactivate');
  {
    const off = await call('PATCH', `/users/${empId}/status`, { token: adminToken, body: { status: 'inactive' } });
    off.status === 200 && off.body.data.user.status === 'inactive' ? ok('employee deactivated') : bad('deactivate', off);

    const blocked = await call('POST', '/auth/login', { body: { identifier: PREFIX + 'emp1', password: 'Changed@456' } });
    blocked.status === 403 ? ok('deactivated employee can no longer log in (403)') : bad('inactive login', blocked);

    const on = await call('PATCH', `/users/${empId}/status`, { token: adminToken, body: { status: 'active' } });
    on.body?.data?.user?.status === 'active' ? ok('employee reactivated') : bad('activate', on);

    const backIn = await call('POST', '/auth/login', { body: { identifier: PREFIX + 'emp1', password: 'Changed@456' } });
    backIn.status === 200 ? ok('reactivated employee can log in again') : bad('reactivated login', backIn);
    empToken = backIn.body?.data?.token || empToken;

    const badStatus = await call('PATCH', `/users/${empId}/status`, { token: adminToken, body: { status: 'deleted' } });
    badStatus.status === 400 ? ok('invalid status value rejected') : bad('status validation', badStatus);
  }

  console.log('\n[6] Self-lockout guards');
  {
    const self = await call('PATCH', `/users/${adminId}/status`, { token: adminToken, body: { status: 'inactive' } });
    self.status === 400 && self.body.code === 'CANNOT_DEACTIVATE_SELF'
      ? ok('admin cannot deactivate their own account') : bad('self-deactivation allowed', self);

    const demote = await call('PUT', `/users/${adminId}`, { token: adminToken, body: { roleId: employeeRole.id } });
    demote.status === 400 ? ok(`admin cannot change their own role: "${demote.body.message}"`) : bad('self-demotion allowed', demote);

    // Second admin, then check the "last active admin" rule releases correctly.
    const second = await call('POST', '/users', {
      token: adminToken,
      body: { name: 'ZZ4 Admin Two', username: PREFIX + 'admin2', email: 'zz4_admin2@sage.local', password: 'AdminTwo@123', roleId: adminRole.id },
    });
    const secondId = second.body?.data?.user?.id;
    secondId ? ok('a second admin can be created') : bad('create second admin', second);
    const nowAllowed = await call('PATCH', `/users/${secondId}/status`, { token: adminToken, body: { status: 'inactive' } });
    nowAllowed.status === 200 ? ok('a non-last admin can be deactivated') : bad('deactivate second admin', nowAllowed);
  }

  console.log('\n[7] Search, filters, pagination');
  {
    // 7 more employees to page through.
    for (let i = 2; i <= 8; i += 1) {
      await call('POST', '/users', {
        token: adminToken,
        body: {
          name: `ZZ4 Bulk ${i}`, username: `${PREFIX}bulk${i}`, email: `zz4_bulk${i}@sage.local`,
          password: 'Bulk@12345', roleId: employeeRole.id, departmentId: i % 2 === 0 ? deptId : null,
          designation: i % 2 === 0 ? 'Editor' : 'Writer',
        },
      });
    }

    const search = await call('GET', `/users?search=${PREFIX}bulk3`, { token: adminToken });
    search.body?.data?.users?.length === 1 ? ok('search by username returns the one match') : bad('search', search.body?.data?.pagination);

    const byName = await call('GET', '/users?search=ZZ4 Bulk', { token: adminToken });
    byName.body?.data?.pagination?.total === 7 ? ok('search by name matches all 7') : bad('search by name', byName.body?.data?.pagination);

    const byDesignation = await call('GET', '/users?search=Editor', { token: adminToken });
    byDesignation.body?.data?.pagination?.total >= 3 ? ok('search also covers designation') : bad('search designation', byDesignation.body?.data?.pagination);

    const byDept = await call('GET', `/users?departmentId=${deptId}`, { token: adminToken });
    byDept.body?.data?.users?.every((u) => u.department?.id === deptId) ? ok(`filter by department (${byDept.body.data.pagination.total} found)`) : bad('department filter', byDept.body?.data);

    const noDept = await call('GET', '/users?departmentId=none', { token: adminToken });
    noDept.body?.data?.users?.every((u) => u.department === null) ? ok('filter departmentId=none returns unassigned only') : bad('none filter', noDept.body?.data);

    const byRole = await call('GET', `/users?roleId=${adminRole.id}`, { token: adminToken });
    byRole.body?.data?.users?.every((u) => u.role.name === 'admin') ? ok('filter by role') : bad('role filter', byRole.body?.data);

    const byStatus = await call('GET', '/users?status=inactive', { token: adminToken });
    byStatus.body?.data?.users?.every((u) => u.status === 'inactive') ? ok('filter by status') : bad('status filter', byStatus.body?.data);

    const p1 = await call('GET', '/users?search=ZZ4 Bulk&page=1&limit=3', { token: adminToken });
    const p2 = await call('GET', '/users?search=ZZ4 Bulk&page=2&limit=3', { token: adminToken });
    const p3 = await call('GET', '/users?search=ZZ4 Bulk&page=3&limit=3', { token: adminToken });
    const pag = p1.body?.data?.pagination;
    pag?.total === 7 && pag.totalPages === 3 && p1.body.data.users.length === 3 && p3.body.data.users.length === 1
      ? ok('pagination: 7 results over 3 pages (3/3/1)') : bad('pagination', pag);
    pag?.hasNext === true && pag?.hasPrev === false && p3.body?.data?.pagination?.hasNext === false
      ? ok('hasNext/hasPrev flags correct') : bad('pagination flags', { p1: pag, p3: p3.body?.data?.pagination });
    const ids1 = p1.body.data.users.map((u) => u.id);
    const ids2 = p2.body.data.users.map((u) => u.id);
    ids1.every((id) => !ids2.includes(id)) ? ok('pages do not overlap') : bad('overlapping pages', { ids1, ids2 });

    const sorted = await call('GET', '/users?search=ZZ4 Bulk&sortBy=name&sortDir=desc', { token: adminToken });
    const names = sorted.body.data.users.map((u) => u.name);
    JSON.stringify(names) === JSON.stringify([...names].sort().reverse()) ? ok('sorting by name desc works') : bad('sorting', names);

    const injection = await call('GET', '/users?sortBy=password_hash', { token: adminToken });
    injection.status === 200 && !('passwordHash' in (injection.body.data.users[0] || {}))
      ? ok('unknown sort field falls back safely, no hash exposed') : bad('sort whitelist', injection.body?.data?.users?.[0]);

    const overLimit = await call('GET', '/users?limit=5000', { token: adminToken });
    overLimit.status === 400 ? ok('limit above the maximum is rejected') : bad('limit cap', overLimit.body?.data?.pagination);
  }

  console.log('\n[8] Employee permissions (must NOT manage other employees)');
  {
    const cases = [
      ['GET', '/users', null],
      ['GET', `/users/${empId}`, null],
      ['GET', '/users/roles', null],
      ['POST', '/users', { name: 'Hacker', username: PREFIX + 'hack', email: 'hack@sage.local', password: 'Hack@1234', roleId: employeeRole.id }],
      ['PUT', `/users/${empId}`, { designation: 'CEO' }],
      ['PATCH', `/users/${adminId}/status`, { status: 'inactive' }],
      ['POST', '/departments', { name: 'ZZ4 Employee Dept' }],
      ['PUT', `/departments/${deptId}`, { name: 'ZZ4 Hacked' }],
    ];
    for (const [method, path, body] of cases) {
      const r = await call(method, path, { token: empToken, body });
      r.status === 403 ? ok(`employee ${method} ${path} -> 403`) : bad(`employee reached ${method} ${path}`, r);
    }

    // Self-escalation attempt: employee tries to make themselves admin.
    const escalate = await call('PUT', `/users/${empId}`, { token: empToken, body: { roleId: adminRole.id } });
    escalate.status === 403 ? ok('employee cannot promote themselves to admin') : bad('privilege escalation!', escalate);
    const check = await call('GET', `/users/${empId}`, { token: adminToken });
    check.body?.data?.user?.role?.name === 'employee' ? ok('role unchanged in the database after the attempt') : bad('role was changed', check.body?.data?.user);

    // Departments are readable by employees (needed for their own filters later).
    const readDepts = await call('GET', '/departments', { token: empToken });
    readDepts.status === 200 ? ok('employee CAN read the department list (read-only)') : bad('employee department read', readDepts);

    const noAuth = await call('GET', '/users');
    noAuth.status === 401 ? ok('unauthenticated GET /users -> 401') : bad('unauthenticated access', noAuth);
  }

  await cleanup();
  console.log(`\n================  ${passed} passed, ${failed} failed  ================\n`);
  if (failed) process.exitCode = 1;
})().catch(async (e) => {
  console.error('UNEXPECTED:', e);
  process.exitCode = 1;
  await cleanup().catch(() => {});
}).finally(() => prisma.$disconnect());
