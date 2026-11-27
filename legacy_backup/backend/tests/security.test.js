/**
 * Phase 21: security audit — attacks the API directly, the way someone who
 * ignores the frontend would.
 *
 *   npm run test:security
 *
 * Starts its own backends (:5077 main, :5078 tight global limit) and an Apps
 * Script emulator. Every account and record it creates is prefixed zzsec_/ZZSEC
 * and removed afterwards. The JWT secret is read from the environment only to
 * forge tokens for negative tests; it is never printed.
 */
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const jwt = require('jsonwebtoken');
const { purgeActivityLogs } = require('./support/purgeActivity');
const { startBackend } = require('./support/backendProcess');
const { createEmulator } = require('./support/appsScriptEmulator');

const prisma = new PrismaClient();
const P = 'zzsec_';
const T = 'ZZSEC';
const PASSWORD = 'Sec@Audit12345';
const FRONTEND = process.env.FRONTEND_URL || 'http://localhost:5173';
const JWT_SECRET = process.env.JWT_SECRET;
const GAS_SECRET = crypto.randomBytes(32).toString('hex');

let BASE;
let passed = 0;
let failed = 0;
const check = (cond, m, extra) => {
  if (cond) { passed++; console.log('  PASS -', m); }
  else { failed++; console.log('  FAIL -', m, extra !== undefined ? ':: ' + JSON.stringify(extra).slice(0, 500) : ''); }
};

async function call(method, p, { token, body, headers = {}, raw } = {}) {
  const h = { ...headers };
  if (token) h.Authorization = `Bearer ${token}`;
  let payload;
  if (raw !== undefined) payload = raw;
  else if (body !== undefined) { h['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  const res = await fetch(BASE + p, { method, headers: h, body: payload });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: res.status, headers: res.headers, text, body: json, data: json?.data };
}

const login = async (username, password = PASSWORD) =>
  (await call('POST', '/auth/login', { body: { identifier: P + username, password } })).data?.token;

/** Anything that looks like an internal detail an error must not reveal. */
const LEAK = /prisma|invalid `|at [\w.<>]+ \(|node_modules|SELECT |INSERT |UPDATE `|\$2[aby]\$|password_?hash|stack|ECONNREFUSED|\.js:\d+/i;

async function cleanup() {
  const users = await prisma.user.findMany({ where: { username: { startsWith: P } }, select: { id: true } });
  const ids = users.map((u) => u.id);
  const clients = await prisma.client.findMany({ where: { name: { startsWith: T } }, select: { id: true } });
  const clientIds = clients.map((c) => c.id);
  await prisma.notification.deleteMany({ where: { userId: { in: ids } } });
  await prisma.taskComment.deleteMany({ where: { OR: [{ userId: { in: ids } }, { task: { clientId: { in: clientIds } } }] } });
  await prisma.taskHistory.deleteMany({ where: { task: { clientId: { in: clientIds } } } });
  await prisma.task.deleteMany({ where: { clientId: { in: clientIds } } });
  await prisma.communication.deleteMany({ where: { clientId: { in: clientIds } } });
  await prisma.projectMember.deleteMany({ where: { project: { clientId: { in: clientIds } } } });
  await prisma.project.deleteMany({ where: { clientId: { in: clientIds } } });
  await prisma.client.deleteMany({ where: { id: { in: clientIds } } });
  await prisma.attendance.deleteMany({ where: { userId: { in: ids } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
  await prisma.department.deleteMany({ where: { name: { startsWith: T } } });
  await purgeActivityLogs(prisma, { where: { OR: [{ userId: { in: ids } }, { description: { contains: T } }, { description: { contains: P } }] } });
}

async function makeUser(username, { role = 'employee', status = 'active', departmentId = null } = {}) {
  const r = await prisma.role.findUniqueOrThrow({ where: { name: role } });
  return prisma.user.create({
    data: {
      name: `${T} ${username}`, username: P + username, email: `${P}${username}@sage.local`,
      passwordHash: await bcrypt.hash(PASSWORD, 12), roleId: r.id, status, departmentId,
    },
  });
}

(async () => {
  if (!JWT_SECRET) throw new Error('JWT_SECRET must be set for the forged-token tests');
  await cleanup();

  const emu = createEmulator({ secret: GAS_SECRET });
  const scriptUrl = await emu.start();
  const backend = await startBackend({
    port: 5077,
    env: { GOOGLE_APPS_SCRIPT_URL: scriptUrl, GOOGLE_APPS_SCRIPT_SECRET: GAS_SECRET, CONTENT_SHEET_CACHE_MS: '0', CONTENT_SHEET_REFRESH_MS: '0', LOGIN_RATE_LIMIT_MAX: '1000', RATE_LIMIT_MAX: '100000' },
  });
  BASE = backend.base;
  const extraBackends = [];

  try {
    // ---------------------------------------------------------------- fixtures
    const dept = await prisma.department.create({ data: { name: `${T} Design` } });
    const admin = await makeUser('admin', { role: 'admin' });
    const emp1 = await makeUser('emp1', { departmentId: dept.id });
    const emp2 = await makeUser('emp2', { departmentId: dept.id });
    await makeUser('victim', { departmentId: dept.id });
    await makeUser('inactive', { status: 'inactive' });

    const A = await login('admin');
    const E1 = await login('emp1');
    const E2 = await login('emp2');
    check(A && E1 && E2, 'fixture accounts log in');

    const client = (await call('POST', '/clients', { token: A, body: { name: `${T} Client One` } })).data?.client;
    const otherClient = (await call('POST', '/clients', { token: A, body: { name: `${T} Client Two` } })).data?.client;
    const project = (await call('POST', '/projects', { token: A, body: { name: `${T} Project`, clientId: client.id, memberIds: [emp1.id] } })).data?.project;
    const task1 = (await call('POST', '/tasks', { token: A, body: { title: `${T} Emp1 task`, clientId: client.id, projectId: project.id, assigneeId: emp1.id } })).data?.task;
    const otherTask = (await call('POST', '/tasks', { token: A, body: { title: `${T} Other task`, clientId: otherClient.id, assigneeId: admin.id } })).data?.task;
    const comm = (await call('POST', '/communications', { token: E1, body: { clientId: client.id, commType: 'phone', message: `${T} call`, commDate: '2026-09-01' } })).data?.communication;
    const otherComm = (await call('POST', '/communications', { token: A, body: { clientId: otherClient.id, commType: 'email', message: `${T} secret deal`, commDate: '2026-09-01' } })).data?.communication;
    check(client && otherClient && project && task1 && otherTask && comm && otherComm, 'fixture records created', { client: !!client, project: !!project, task1: !!task1, otherTask: !!otherTask, comm: !!comm, otherComm: !!otherComm });

    // ======================================================================
    console.log('\n=== 1. HTTP HARDENING: HELMET, CORS, HEADERS ===');
    // ======================================================================
    const health = await call('GET', '/health');
    const h = health.headers;
    check(!h.get('x-powered-by'), 'X-Powered-By is not sent');
    check(h.get('x-content-type-options') === 'nosniff', 'X-Content-Type-Options: nosniff');
    check(!!h.get('content-security-policy'), 'Content-Security-Policy is set');
    check(/SAMEORIGIN|DENY/i.test(h.get('x-frame-options') || ''), 'X-Frame-Options blocks framing');
    check(!!h.get('strict-transport-security'), 'Strict-Transport-Security is set');
    check(h.get('referrer-policy') === 'no-referrer', 'Referrer-Policy: no-referrer');
    check(!/database|version|mysql|prisma/i.test(JSON.stringify(health.body?.data || {}).replace(/"database":"(connected|disconnected)"/, '')), 'health check reveals only up/down status', health.body);

    const evil = await call('GET', '/health', { headers: { Origin: 'https://evil.example' } });
    check(!evil.headers.get('access-control-allow-origin'), 'CORS: an unknown origin gets no Access-Control-Allow-Origin');
    const pre = await fetch(BASE + '/users', { method: 'OPTIONS', headers: { Origin: 'https://evil.example', 'Access-Control-Request-Method': 'GET', 'Access-Control-Request-Headers': 'authorization' } });
    check(!pre.headers.get('access-control-allow-origin'), 'CORS: preflight from an unknown origin is not approved');
    const good = await call('GET', '/health', { headers: { Origin: FRONTEND } });
    check(good.headers.get('access-control-allow-origin') === FRONTEND, 'CORS: the configured frontend origin is allowed');
    const nullOrigin = await call('GET', '/health', { headers: { Origin: 'null' } });
    check(!nullOrigin.headers.get('access-control-allow-origin'), 'CORS: the "null" origin (sandboxed iframes, file://) is not allowed');

    const apiJson = await call('GET', '/auth/me', { token: A });
    check(/no-store/.test(apiJson.headers.get('cache-control') || ''), 'authenticated responses are not cacheable (Cache-Control: no-store)', apiJson.headers.get('cache-control'));

    // ======================================================================
    console.log('\n=== 2. NO TOKEN: EVERY PROTECTED ENDPOINT ANSWERS 401 ===');
    // ======================================================================
    const PROTECTED = [
      ['GET', '/auth/me'], ['POST', '/auth/logout'], ['GET', '/auth/admin-check'],
      ['GET', '/users'], ['POST', '/users'], ['GET', '/users/roles'], ['GET', `/users/${emp1.id}`], ['PUT', `/users/${emp1.id}`], ['PATCH', `/users/${emp1.id}/status`],
      ['GET', '/departments'], ['POST', '/departments'], ['PUT', `/departments/${dept.id}`],
      ['GET', '/clients'], ['GET', '/clients/options'], ['GET', `/clients/${client.id}`], ['GET', `/clients/${client.id}/overview`], ['POST', '/clients'], ['PUT', `/clients/${client.id}`], ['PATCH', `/clients/${client.id}/status`], ['DELETE', `/clients/${client.id}`],
      ['GET', '/projects'], ['GET', `/projects/${project.id}`], ['GET', `/projects/${project.id}/detail`], ['POST', '/projects'], ['PUT', `/projects/${project.id}`], ['PUT', `/projects/${project.id}/members`], ['DELETE', `/projects/${project.id}`],
      ['GET', '/tasks'], ['GET', `/tasks/${task1.id}`], ['POST', '/tasks'], ['PUT', `/tasks/${task1.id}`], ['PATCH', `/tasks/${task1.id}/status`], ['PATCH', `/tasks/${task1.id}/assign`], ['POST', `/tasks/${task1.id}/comments`], ['DELETE', `/tasks/${task1.id}`],
      ['GET', '/dashboard/me'], ['GET', '/dashboard/admin'],
      ['GET', '/attendance/me'], ['GET', '/attendance/me/today'], ['GET', '/attendance/daily'], ['GET', '/attendance/monthly'], ['GET', '/attendance/sessions'], ['PATCH', '/attendance/sessions/1'],
      ['GET', '/content'], ['GET', '/content/options'], ['POST', '/content'], ['GET', '/content/1'], ['PUT', '/content/1'], ['DELETE', '/content/1'], ['POST', '/content/1/actions/publish'],
      ['GET', '/notifications'], ['GET', '/notifications/unread-count'], ['PATCH', '/notifications/read-all'], ['PATCH', '/notifications/1/read'],
      ['GET', '/communications'], ['POST', '/communications'], ['GET', `/communications/${comm.id}`], ['PUT', `/communications/${comm.id}`],
      ['GET', '/activity-logs'], ['GET', '/activity-logs/options'],
      ['GET', '/reports/options'], ['GET', `/reports/employee?month=2026-09&employeeId=${emp1.id}`], ['GET', `/reports/employee/export?month=2026-09&employeeId=${emp1.id}&format=csv`],
      ['GET', '/search?q=zzsec'],
    ];
    const noToken = [];
    for (const [m, p] of PROTECTED) {
      const r = await call(m, p, { body: m === 'GET' ? undefined : {} });
      if (r.status !== 401) noToken.push(`${m} ${p} -> ${r.status}`);
    }
    check(noToken.length === 0, `all ${PROTECTED.length} protected endpoints reject a request with no token`, noToken);

    // ======================================================================
    console.log('\n=== 3. JWT ATTACKS ===');
    // ======================================================================
    const decoded = jwt.decode(A);
    const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const attempts = {
      garbage: 'not-a-jwt',
      emptyBearer: '',
      algNone: `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ ...decoded })}.`,
      wrongSecret: jwt.sign({ sub: admin.id, role: 'admin', sid: decoded.sid }, 'a'.repeat(64), { issuer: 'sage-crm', expiresIn: '1h' }),
      tamperedPayload: (() => { const [hh, , s] = E1.split('.'); return `${hh}.${b64({ ...jwt.decode(E1), sub: admin.id, role: 'admin' })}.${s}`; })(),
      wrongIssuer: jwt.sign({ sub: admin.id, role: 'admin', sid: decoded.sid }, JWT_SECRET, { issuer: 'someone-else', expiresIn: '1h' }),
      noIssuer: jwt.sign({ sub: admin.id, role: 'admin', sid: decoded.sid }, JWT_SECRET, { expiresIn: '1h' }),
      expired: jwt.sign({ sub: admin.id, role: 'admin', sid: decoded.sid, iat: Math.floor(Date.now() / 1000) - 7200, exp: Math.floor(Date.now() / 1000) - 3600 }, JWT_SECRET, { issuer: 'sage-crm' }),
      hs512: jwt.sign({ sub: admin.id, role: 'admin', sid: decoded.sid }, JWT_SECRET, { issuer: 'sage-crm', expiresIn: '1h', algorithm: 'HS512' }),
      // Signed with the real secret but carrying no attendance session: cannot be revoked by logout.
      noSession: jwt.sign({ sub: admin.id, role: 'admin' }, JWT_SECRET, { issuer: 'sage-crm', expiresIn: '1h' }),
      // Someone else's open session id.
      foreignSession: jwt.sign({ sub: admin.id, role: 'admin', sid: jwt.decode(E1).sid }, JWT_SECRET, { issuer: 'sage-crm', expiresIn: '1h' }),
      stringSub: jwt.sign({ sub: `${admin.id} OR 1=1`, role: 'admin', sid: decoded.sid }, JWT_SECRET, { issuer: 'sage-crm', expiresIn: '1h' }),
      unknownUser: jwt.sign({ sub: 2147483000, role: 'admin', sid: decoded.sid }, JWT_SECRET, { issuer: 'sage-crm', expiresIn: '1h' }),
    };
    for (const [name, tok] of Object.entries(attempts)) {
      const r = await call('GET', '/users', { headers: { Authorization: `Bearer ${tok}` } });
      check(r.status === 401 && !LEAK.test(r.text), `JWT attack "${name}" is rejected with 401 and no internals`, { status: r.status, body: r.body });
    }
    const basic = await call('GET', '/users', { headers: { Authorization: `Basic ${Buffer.from('admin:x').toString('base64')}` } });
    check(basic.status === 401, 'non-Bearer Authorization scheme is rejected');
    const qs = await call('GET', `/users?token=${A}`);
    check(qs.status === 401, 'a token in the query string is not accepted');
    const cookie = await call('GET', '/users', { headers: { Cookie: `token=${A}` } });
    check(cookie.status === 401, 'a token in a cookie is not accepted');
    check(decoded.alg === undefined && jwt.decode(A, { complete: true }).header.alg === 'HS256', 'issued tokens are HS256');
    check(!('password' in decoded) && !('passwordHash' in decoded) && !('email' in decoded), 'token payload carries no password or personal data', Object.keys(decoded));
    const lifetime = decoded.exp - decoded.iat;
    check(lifetime > 0 && lifetime <= 24 * 3600, 'tokens expire within 24 hours', lifetime);

    // ======================================================================
    console.log('\n=== 4. ADMIN-ONLY ENDPOINTS AS AN EMPLOYEE: 403 ===');
    // ======================================================================
    const ADMIN_ONLY = [
      ['GET', '/auth/admin-check'],
      ['GET', '/users'], ['POST', '/users', { name: 'X', username: 'zzsec_x', email: 'zzsec_x@sage.local', password: 'Hack@12345', roleId: 1 }],
      ['GET', '/users/roles'], ['GET', '/users/options'], ['GET', `/users/${emp1.id}`],
      ['PUT', `/users/${emp1.id}`, { roleId: 1 }], ['PATCH', `/users/${emp2.id}/status`, { status: 'inactive' }],
      ['POST', '/departments', { name: `${T} Hack` }], ['PUT', `/departments/${dept.id}`, { name: `${T} Hacked` }],
      ['POST', '/clients', { name: `${T} Hack` }], ['PUT', `/clients/${client.id}`, { name: `${T} Hacked` }], ['PATCH', `/clients/${client.id}/status`, { status: 'inactive' }], ['DELETE', `/clients/${client.id}`],
      ['POST', '/projects', { name: `${T} Hack`, clientId: client.id }], ['PUT', `/projects/${project.id}`, { name: 'Hacked' }], ['PUT', `/projects/${project.id}/members`, { memberIds: [emp1.id, emp2.id] }], ['DELETE', `/projects/${project.id}`],
      ['POST', '/tasks', { title: `${T} Hack`, clientId: client.id }], ['PATCH', `/tasks/${task1.id}/priority`, { priority: 'urgent' }], ['PATCH', `/tasks/${task1.id}/assign`, { assigneeId: emp2.id }], ['DELETE', `/tasks/${task1.id}`],
      ['GET', '/dashboard/admin'],
      ['GET', '/attendance/daily'], ['GET', '/attendance/monthly'], ['GET', `/attendance/users/${emp2.id}`], ['GET', '/attendance/sessions'], ['PATCH', '/attendance/sessions/1', { logoutAt: new Date().toISOString() }],
      ['GET', '/activity-logs'], ['GET', '/activity-logs/options'], ['GET', '/activity-logs/1'],
      ['GET', '/reports/options'], ['GET', `/reports/employee?month=2026-09&employeeId=${emp2.id}`], ['GET', `/reports/client?month=2026-09&clientId=${client.id}`], ['GET', `/reports/employee/export?month=2026-09&employeeId=${emp2.id}&format=pdf`],
    ];
    const notForbidden = [];
    for (const [m, p, body] of ADMIN_ONLY) {
      const r = await call(m, p, { token: E1, body: m === 'GET' ? undefined : body || {} });
      if (r.status !== 403) notForbidden.push(`${m} ${p} -> ${r.status}`);
    }
    check(notForbidden.length === 0, `all ${ADMIN_ONLY.length} admin-only endpoints refuse an employee (403)`, notForbidden);
    const stillEmployee = await prisma.user.findUnique({ where: { id: emp1.id }, include: { role: true } });
    const stillActive = await prisma.user.findUnique({ where: { id: emp2.id } });
    const stillClient = await prisma.client.findUnique({ where: { id: client.id } });
    const stillTask = await prisma.task.findUnique({ where: { id: task1.id } });
    check(stillEmployee.role.name === 'employee' && stillActive.status === 'active' && stillClient && stillClient.name === `${T} Client One` && stillTask && stillTask.assigneeId === emp1.id,
      'nothing changed in the database after the refused admin requests');

    // ======================================================================
    console.log('\n=== 5. EMPLOYEE SCOPE: OTHER PEOPLE\'S RECORDS (IDOR) ===');
    // ======================================================================
    const idor = [
      ['GET', `/tasks/${otherTask.id}`], ['PUT', `/tasks/${otherTask.id}`, { notes: 'hacked' }], ['PATCH', `/tasks/${otherTask.id}/status`, { status: 'completed' }], ['POST', `/tasks/${otherTask.id}/comments`, { comment: 'hacked' }],
      ['GET', `/clients/${otherClient.id}`], ['GET', `/clients/${otherClient.id}/overview`],
      ['GET', `/communications/${otherComm.id}`], ['PUT', `/communications/${otherComm.id}`, { message: 'hacked' }],
      ['POST', '/communications', { clientId: otherClient.id, commType: 'phone', message: 'hacked', commDate: '2026-09-01' }],
    ];
    const leaks = [];
    for (const [m, p, body] of idor) {
      const r = await call(m, p, { token: E1, body });
      if (r.status !== 404) leaks.push(`${m} ${p} -> ${r.status}`);
    }
    check(leaks.length === 0, 'an employee gets 404 for records outside their scope (read and write)', leaks);
    const e2OnE1 = [
      await call('GET', `/tasks/${task1.id}`, { token: E2 }),
      await call('PATCH', `/tasks/${task1.id}/status`, { token: E2, body: { status: 'completed' } }),
      await call('GET', `/projects/${project.id}`, { token: E2 }),
      await call('PUT', `/communications/${comm.id}`, { token: E2, body: { message: 'hacked' } }),
    ];
    check(e2OnE1.every((r) => r.status === 404), 'a colleague in the same department cannot read or change emp1\'s task, project or communication', e2OnE1.map((r) => r.status));
    const e1Lists = (await call('GET', '/tasks?limit=100', { token: E1 })).data.tasks.map((t) => t.id);
    check(e1Lists.includes(task1.id) && !e1Lists.includes(otherTask.id), 'list endpoints are scoped too (not only detail pages)');
    const e1Comms = (await call('GET', `/communications?clientId=${otherClient.id}`, { token: E1 })).data.communications;
    check(e1Comms.length === 0, 'filtering a list by an out-of-scope client returns nothing');
    const noteIdor = await prisma.notification.create({ data: { userId: emp2.id, type: 'task_assigned', title: `${T} private note` } }).catch(() => null);
    if (noteIdor) {
      const r = await call('PATCH', `/notifications/${noteIdor.id}/read`, { token: E1 });
      check(r.status === 404, 'marking someone else\'s notification as read answers 404', r.status);
      check((await call('GET', '/notifications?limit=100', { token: E1 })).data.notifications.every((n) => n.id !== noteIdor.id), 'someone else\'s notification never appears in the list');
    }
    const empSelfEdit = await call('PUT', `/tasks/${task1.id}`, { token: E1, body: { assigneeId: emp2.id, priority: 'urgent' } });
    check(empSelfEdit.status === 403, 'an assignee cannot reassign or reprioritise their own task through the general update', empSelfEdit.status);
    const massAssign = await call('PUT', `/tasks/${task1.id}`, { token: E1, body: { notes: 'fine', createdById: emp1.id, clientId: otherClient.id, role: 'admin', isAdmin: true } });
    const afterMass = await prisma.task.findUnique({ where: { id: task1.id } });
    check(massAssign.status === 403 && afterMass.clientId === client.id, 'extra fields (clientId, createdById, role) in an employee update are refused, not applied', massAssign.status);
    const content = await call('POST', '/content', { token: E1, body: { clientId: client.id, topic: `${T} hack`, contentDate: '2026-09-20', platform: 'Instagram' } });
    check(content.status === 403, 'a non-SMM employee cannot create content', content.status);
    const dash = await call('GET', `/dashboard/me?userId=${admin.id}`, { token: E1 });
    check(dash.status === 400 || (dash.status === 200 && JSON.stringify(dash.data).indexOf(`${T} Other task`) === -1), 'the dashboard ignores/refuses a userId parameter');

    // ======================================================================
    console.log('\n=== 6. INPUT VALIDATION & INJECTION ===');
    // ======================================================================
    const sqlLogin = await call('POST', '/auth/login', { body: { identifier: "' OR '1'='1' -- ", password: "' OR '1'='1" } });
    check(sqlLogin.status === 401, 'SQL injection in login is just a failed login');
    const nosql = await call('POST', '/auth/login', { body: { identifier: { $ne: null }, password: { $ne: null } } });
    check(nosql.status === 400, 'object/operator payloads in login are rejected by validation');
    const arrLogin = await call('POST', '/auth/login', { body: { identifier: [P + 'admin'], password: [PASSWORD] } });
    check(arrLogin.status === 400, 'array payloads in login are rejected');
    const usersBefore = await prisma.user.count();
    const sqlSearch = await call('GET', `/tasks?search=${encodeURIComponent("'; DROP TABLE users; --")}`, { token: A });
    const sqlSearch2 = await call('GET', `/search?q=${encodeURIComponent("x' UNION SELECT password_hash FROM users --")}`, { token: A });
    check(sqlSearch.status === 200 && sqlSearch2.status === 200 && (await prisma.user.count()) === usersBefore && !/\$2[aby]\$/.test(sqlSearch2.text), 'SQL in search text is treated as text (no error, no data, tables intact)');
    const sortInj = await call('GET', `/tasks?sortBy=${encodeURIComponent('title; DROP TABLE tasks')}&sortDir=asc`, { token: A });
    check(sortInj.status === 200 || sortInj.status === 400, 'an injected sort column is ignored or refused', sortInj.status);
    const badDir = await call('GET', '/tasks?sortDir=DESC%3B', { token: A });
    check(badDir.status === 400, 'an invalid sort direction is refused');
    for (const bad of ['1%20OR%201%3D1', '-1', '0', '1.5', 'abc', '99999999999', '9007199254740993']) {
      const r = await call('GET', `/tasks/${bad}`, { token: A });
      check(r.status === 400 && !LEAK.test(r.text), `malformed id "${decodeURIComponent(bad)}" -> 400 without internals`, { status: r.status, body: r.body });
    }
    const hugeQueryId = await call('GET', '/tasks?clientId=99999999999', { token: A });
    check(hugeQueryId.status === 400 && !LEAK.test(hugeQueryId.text), 'an out-of-range id in a query filter -> 400 without internals', { status: hugeQueryId.status, body: hugeQueryId.body });
    const hugeBodyId = await call('POST', '/tasks', { token: A, body: { title: `${T} x`, clientId: 99999999999 } });
    check(hugeBodyId.status === 400 && !LEAK.test(hugeBodyId.text), 'an out-of-range id in a request body -> 400 without internals', { status: hugeBodyId.status, body: hugeBodyId.body });
    const bigPage = await call('GET', '/tasks?page=99999999999', { token: A });
    check(bigPage.status === 400 || bigPage.status === 200, 'an absurd page number does not crash', bigPage.status);
    check(!LEAK.test(bigPage.text), 'an absurd page number reveals no internals', bigPage.body);
    const arrayQuery = await call('GET', '/tasks?status=to_do&status=completed', { token: A });
    check(arrayQuery.status === 400, 'repeated query parameters (arrays) are refused, not passed to the database');
    const objQuery = await call('GET', '/tasks?search[contains]=x', { token: A });
    check(objQuery.status === 400, 'object-shaped query parameters are refused');

    const malformed = await call('POST', '/auth/login', { raw: '{"identifier": "x", ', headers: { 'Content-Type': 'application/json' } });
    check(malformed.status === 400 && !LEAK.test(malformed.text) && !/Unexpected|JSON at position|SyntaxError/i.test(malformed.text) && malformed.body?.success === false, 'malformed JSON -> 400 with a plain message (no parser internals)', malformed.body || malformed.text);
    const big = await call('POST', '/communications', { token: A, raw: JSON.stringify({ message: 'x'.repeat(3 * 1024 * 1024) }), headers: { 'Content-Type': 'application/json' } });
    check(big.status === 413 && big.body?.success === false && !LEAK.test(big.text), 'oversized body -> 413 with the standard error envelope', { status: big.status, text: big.text.slice(0, 200) });
    const proto = await call('PUT', `/tasks/${task1.id}`, { token: E1, raw: '{"notes":"ok","__proto__":{"isAdmin":true},"constructor":{"prototype":{"role":"admin"}}}', headers: { 'Content-Type': 'application/json' } });
    const stillEmp = await call('GET', '/users', { token: E1 });
    check([200, 403].includes(proto.status) && stillEmp.status === 403 && ({}).isAdmin === undefined, 'prototype-pollution payloads have no effect');
    const longText = await call('POST', `/tasks/${task1.id}/comments`, { token: E1, body: { comment: 'x'.repeat(6000) } });
    check(longText.status === 400, 'over-long text fields are refused by validation');
    const xss = await call('POST', `/tasks/${task1.id}/comments`, { token: E1, body: { comment: '<img src=x onerror=alert(1)><script>alert(1)</script>' } });
    check(xss.status === 201 && xss.headers.get('content-type').startsWith('application/json'), 'HTML in text is stored as data and served only as JSON (React escapes it on render)');
    const badProfile = await call('PUT', `/users/${emp2.id}`, { token: A, body: { profileImage: 'javascript:alert(1)' } });
    check(badProfile.status === 400, 'javascript: URLs are refused for profile images');
    const weakPw = await call('POST', '/users', { token: A, body: { name: `${T} Weak`, username: `${P}weak`, email: `${P}weak@sage.local`, password: 'short', roleId: 2 } });
    check(weakPw.status === 400, 'passwords shorter than 8 characters are refused');
    const longPw = await call('POST', '/users', { token: A, body: { name: `${T} Long`, username: `${P}longpw`, email: `${P}longpw@sage.local`, password: 'L0ng!'.repeat(15), roleId: 2 } });
    check(longPw.status === 400, 'passwords longer than the 72-byte bcrypt limit are refused (no silent truncation)', longPw.status);
    const unknownRoute = await call('GET', '/../../etc/passwd', { token: A });
    check(unknownRoute.status === 404 && !/root:/.test(unknownRoute.text), 'path traversal attempts only reach the JSON 404');
    const notFound = await call('GET', `/nope/${'<script>'.repeat(3)}`);
    check(notFound.status === 404 && notFound.headers.get('content-type').startsWith('application/json'), 'unknown routes answer JSON 404 (no HTML reflection)');

    // Report file names come from database text: header injection must be impossible.
    await prisma.client.update({ where: { id: client.id }, data: { name: `${T} Evil"\r\nSet-Cookie: pwned=1` } }).catch(() => {});
    const exp = await fetch(`${BASE}/reports/client/export?month=2026-09&clientId=${client.id}&format=csv`, { headers: { Authorization: `Bearer ${A}` } });
    check(exp.status === 200 && !exp.headers.get('set-cookie') && /^attachment; filename="[a-z0-9.-]+"$/.test(exp.headers.get('content-disposition') || ''), 'report download file names cannot inject headers', exp.headers.get('content-disposition'));
    await prisma.client.update({ where: { id: client.id }, data: { name: `${T} Client One` } });
    const csvText = await exp.text();
    check(!/^[=+\-@]/m.test(csvText.split('\n').slice(1).map((l) => l.replace(/^"/, '')).join('\n').replace(/^-{2,}/gm, '')), 'CSV cells cannot start a spreadsheet formula');

    // ======================================================================
    console.log('\n=== 7. PASSWORDS & SENSITIVE DATA ===');
    // ======================================================================
    const stored = await prisma.user.findUnique({ where: { id: emp1.id }, select: { passwordHash: true } });
    check(/^\$2[aby]\$1[2-9]\$/.test(stored.passwordHash) && !stored.passwordHash.includes(PASSWORD), 'passwords are stored as bcrypt hashes with cost ≥ 12');
    const created = await call('POST', '/users', { token: A, body: { name: `${T} New Hire`, username: `${P}newhire`, email: `${P}newhire@sage.local`, password: 'NewHire@12345', roleId: (await prisma.role.findUnique({ where: { name: 'employee' } })).id } });
    const createdRow = await prisma.user.findUnique({ where: { username: `${P}newhire` } });
    check(created.status === 201 && createdRow && createdRow.passwordHash !== 'NewHire@12345' && (await bcrypt.compare('NewHire@12345', createdRow.passwordHash)), 'API-created users get a bcrypt hash, never the plain password');
    const sensitiveResponses = [
      await call('GET', '/auth/me', { token: A }),
      await call('GET', '/users?limit=100', { token: A }),
      await call('GET', `/users/${emp1.id}`, { token: A }),
      await call('GET', '/users/options', { token: A }),
      created,
      await call('POST', '/auth/login', { body: { identifier: `${P}emp2`, password: PASSWORD } }),
      await call('GET', `/search?q=${P}`, { token: A }),
      await call('GET', `/projects/${project.id}/detail`, { token: A }),
      await call('GET', `/tasks/${task1.id}`, { token: A }),
      await call('GET', '/attendance/sessions?limit=50', { token: A }),
      await call('GET', `/activity-logs?search=${T}&limit=100`, { token: A }),
      await call('GET', '/dashboard/admin', { token: A }),
      await call('GET', `/reports/employee?month=2026-09&employeeId=${emp1.id}`, { token: A }),
    ];
    const hashLeak = sensitiveResponses.filter((r) => /passwordHash|password_hash|\$2[aby]\$\d\d\$/.test(r.text));
    check(hashLeak.length === 0, 'no response contains a password hash (users, login, search, tasks, projects, attendance, activity, reports)', hashLeak.map((r) => r.text.slice(0, 120)));
    const secretLeak = sensitiveResponses.filter((r) => r.text.includes(JWT_SECRET) || r.text.includes(GAS_SECRET) || r.text.includes(scriptUrl));
    check(secretLeak.length === 0, 'no response contains the JWT secret, the Apps Script secret or its URL');
    await call('PUT', `/users/${emp2.id}`, { token: A, body: { password: 'Changed@12345' } });
    const pwLog = await prisma.activityLog.findFirst({ where: { action: 'EMPLOYEE_PASSWORD_CHANGED', entityId: emp2.id }, orderBy: { id: 'desc' } });
    check(pwLog && !pwLog.description.includes('Changed@12345'), 'the activity log records a password change without the password');
    const failLog = await call('POST', '/auth/login', { body: { identifier: `${P}emp1`, password: 'Wrong-Guess-99' } });
    const failEntry = await prisma.activityLog.findFirst({ where: { action: 'LOGIN_FAILED', userId: emp1.id }, orderBy: { id: 'desc' } });
    check(failLog.status === 401 && failEntry && !failEntry.description.includes('Wrong-Guess-99'), 'failed-login log entries never contain the attempted password');

    // Account enumeration: unknown user and wrong password look identical.
    const unknown = await call('POST', '/auth/login', { body: { identifier: `${P}does-not-exist`, password: 'Whatever@123' } });
    const wrongPw = await call('POST', '/auth/login', { body: { identifier: `${P}emp1`, password: 'Whatever@123' } });
    check(unknown.status === wrongPw.status && unknown.body.message === wrongPw.body.message && unknown.body.code === wrongPw.body.code, 'unknown user and wrong password give the same status, message and code');
    const inactiveWrong = await call('POST', '/auth/login', { body: { identifier: `${P}inactive`, password: 'Whatever@123' } });
    check(inactiveWrong.body.message === wrongPw.body.message, 'an inactive account is not revealed without the right password');

    // ======================================================================
    console.log('\n=== 8. SESSIONS: LOGOUT, DEACTIVATION, PASSWORD & ROLE CHANGES ===');
    // ======================================================================
    const L1 = await login('victim');
    check((await call('POST', '/auth/logout', { token: L1 })).status === 200, 'logout succeeds');
    const afterLogout = await call('GET', '/auth/me', { token: L1 });
    check(afterLogout.status === 401, 'a logged-out token is rejected immediately', afterLogout.status);

    const victim = await prisma.user.findUnique({ where: { username: `${P}victim` } });
    const V1 = await login('victim');
    await call('PUT', `/users/${victim.id}`, { token: A, body: { password: 'Reset@123456' } });
    const afterReset = await call('GET', '/auth/me', { token: V1 });
    check(afterReset.status === 401, 'changing a user\'s password signs out their existing sessions', { status: afterReset.status, body: afterReset.body });
    const openAfterReset = await prisma.attendance.count({ where: { userId: victim.id, sessionStatus: 'open' } });
    check(openAfterReset === 0, 'the password change closes the user\'s open attendance session', openAfterReset);
    const oldPw = await call('POST', '/auth/login', { body: { identifier: `${P}victim`, password: PASSWORD } });
    check(oldPw.status === 401, 'the old password no longer works');

    const V2 = await login('victim', 'Reset@123456');
    await call('PATCH', `/users/${victim.id}/status`, { token: A, body: { status: 'inactive' } });
    const afterDeactivate = await call('GET', '/tasks', { token: V2 });
    check([401, 403].includes(afterDeactivate.status), 'a deactivated user\'s token stops working immediately', afterDeactivate.status);
    const openAfterDeactivate = await prisma.attendance.count({ where: { userId: victim.id, sessionStatus: 'open' } });
    check(openAfterDeactivate === 0, 'deactivation closes the user\'s open attendance session', openAfterDeactivate);
    await call('PATCH', `/users/${victim.id}/status`, { token: A, body: { status: 'active' } });
    const afterReactivate = await call('GET', '/tasks', { token: V2 });
    check(afterReactivate.status === 401, 'reactivating the account does not revive the old token', afterReactivate.status);

    const promoted = await makeUser('promoted', { role: 'admin' });
    const PR = await login('promoted');
    check((await call('GET', '/users', { token: PR })).status === 200, 'admin token works before demotion');
    await call('PUT', `/users/${promoted.id}`, { token: A, body: { roleId: (await prisma.role.findUnique({ where: { name: 'employee' } })).id } });
    check((await call('GET', '/users', { token: PR })).status === 403, 'a demoted admin loses admin access on the very next request (role read from the database, not the token)');

    const selfDemote = await call('PUT', `/users/${admin.id}`, { token: A, body: { roleId: (await prisma.role.findUnique({ where: { name: 'employee' } })).id } });
    check(selfDemote.status >= 400 && selfDemote.status < 500, 'an admin cannot demote themselves', selfDemote.status);
    const selfDeactivate = await call('PATCH', `/users/${admin.id}/status`, { token: A, body: { status: 'inactive' } });
    check(selfDeactivate.status >= 400 && selfDeactivate.status < 500, 'an admin cannot deactivate themselves', selfDeactivate.status);

    // ======================================================================
    console.log('\n=== 9. GOOGLE APPS SCRIPT CREDENTIALS ===');
    // ======================================================================
    const contentList = await call('GET', '/content', { token: A });
    check(contentList.status === 200 && !contentList.text.includes(GAS_SECRET) && !contentList.text.includes(scriptUrl), 'content calendar works through the backend without exposing the script URL or secret');
    const direct = emu.call({ action: 'list' });
    check(direct.ok === false && direct.error.code === 'UNAUTHORIZED', 'the Apps Script rejects a request without the secret');
    const wrongSecret = emu.call({ secret: GAS_SECRET.slice(0, -1) + (GAS_SECRET.endsWith('a') ? 'b' : 'a'), action: 'list' });
    check(wrongSecret.ok === false && wrongSecret.error.code === 'UNAUTHORIZED', 'the Apps Script rejects a nearly-correct secret');
    const weakEmu = createEmulator({ secret: 'short' });
    const weak = weakEmu.call({ secret: 'short', action: 'list' });
    check(weak.ok === false && weak.error.code === 'UNAUTHORIZED', 'the Apps Script refuses to run with a weak SHARED_SECRET (shorter than 32 characters)', weak);

    const misconfigured = await startBackend({ port: 5079, env: { GOOGLE_APPS_SCRIPT_URL: scriptUrl, GOOGLE_APPS_SCRIPT_SECRET: 'wrong-secret-'.repeat(4), LOGIN_RATE_LIMIT_MAX: '1000' } });
    extraBackends.push(misconfigured);
    const MA = await (async () => { const r = await fetch(`${misconfigured.base}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ identifier: `${P}admin`, password: PASSWORD }) }); return (await r.json()).data?.token; })();
    const mis = await fetch(`${misconfigured.base}/content`, { headers: { Authorization: `Bearer ${MA}` } });
    const misText = await mis.text();
    check(mis.status === 502 && !misText.includes(scriptUrl) && !misText.includes('wrong-secret') && !/UNAUTHORIZED.*secret/i.test(JSON.parse(misText).message), 'a wrong backend secret gives a generic 502 (no URL, no secret, no script message)', misText);
    check(!misconfigured.output().includes('wrong-secret') && !misconfigured.output().includes(scriptUrl), 'the backend log never prints the Apps Script secret or URL');
    const frontendDir = path.resolve(__dirname, '../../frontend');
    const scanFiles = [];
    const walk = (d) => { for (const f of fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }) : []) { const full = path.join(d, f.name); if (f.isDirectory()) { if (!['node_modules', '.tmp'].includes(f.name)) walk(full); } else if (/\.(js|jsx|mjs|html|css|json|env)$/.test(f.name)) scanFiles.push(full); } };
    walk(path.join(frontendDir, 'src')); walk(path.join(frontendDir, 'dist')); walk(path.join(frontendDir, 'public'));
    ['.env', '.env.local', '.env.production'].forEach((f) => fs.existsSync(path.join(frontendDir, f)) && scanFiles.push(path.join(frontendDir, f)));
    const envSecrets = [process.env.JWT_SECRET, process.env.GOOGLE_APPS_SCRIPT_SECRET, process.env.GOOGLE_APPS_SCRIPT_URL, (process.env.DATABASE_URL || '').split('@')[0]].filter((s) => s && s.length > 12);
    const inFrontend = scanFiles.filter((f) => { const t = fs.readFileSync(f, 'utf8'); return envSecrets.some((s) => t.includes(s)) || /JWT_SECRET|GOOGLE_APPS_SCRIPT_SECRET|DATABASE_URL/.test(t); });
    check(scanFiles.length > 0 && inFrontend.length === 0, `no backend secret or secret variable name appears in the frontend source or build (${scanFiles.length} files scanned)`, inFrontend);

    // ======================================================================
    console.log('\n=== 10. RATE LIMITING ===');
    // ======================================================================
    const limited = await startBackend({ port: 5078, env: { LOGIN_RATE_LIMIT_MAX: '5', RATE_LIMIT_MAX: '40' } });
    extraBackends.push(limited);
    const statuses = [];
    for (let i = 0; i < 7; i++) {
      const r = await fetch(`${limited.base}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ identifier: `${P}emp1`, password: `bad-${i}` }) });
      statuses.push(r.status);
    }
    check(statuses.slice(0, 5).every((s) => s === 401) && statuses.slice(5).every((s) => s === 429), 'login is limited after 5 failed attempts (429)', statuses);
    const lockedOut = await fetch(`${limited.base}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ identifier: `${P}emp1`, password: PASSWORD }) });
    const lockedBody = await lockedOut.json();
    check(lockedOut.status === 429 && lockedBody.success === false, 'once limited, even the right password is refused until the window passes (no brute-force oracle)', lockedOut.status);
    const globalStatuses = [];
    for (let i = 0; i < 45; i++) globalStatuses.push((await fetch(`${limited.base}/tasks`)).status);
    check(globalStatuses.includes(429), 'the global API limit answers 429 once exceeded', globalStatuses.slice(-6));
    const limitedRes = await fetch(`${limited.base}/tasks`);
    check(limitedRes.headers.get('ratelimit-limit') || limitedRes.headers.get('ratelimit'), 'rate-limit headers tell clients the limit');
  } catch (err) {
    failed++;
    console.error('  ERROR -', err);
  } finally {
    for (const b of extraBackends) await b.stop();
    await backend.stop();
    await emu.stop();
    await cleanup();
    await prisma.$disconnect();
    console.log(`\n================  ${passed} passed, ${failed} failed  ================`);
    process.exit(failed ? 1 : 0);
  }
})().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect();
  process.exit(1);
});
