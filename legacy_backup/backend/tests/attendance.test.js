/**
 * Attendance tests: normal login/logout, multiple sessions, missed logout,
 * different employees, monthly filtering, and access control.
 *
 *   npm run test:attendance
 *
 * Live login/logout goes through the real API. Historical and "abandoned"
 * sessions are written directly to the database with exact timestamps, then
 * everything is read back over HTTP.
 */
const { PrismaClient } = require('@prisma/client');
const { purgeActivityLogs } = require('./support/purgeActivity');
const bcrypt = require('bcryptjs');

const BASE = 'http://localhost:5000/api';
const prisma = new PrismaClient();
const P = 'zza_';

let passed = 0;
let failed = 0;
const check = (cond, m, extra) => {
  if (cond) { passed++; console.log('  PASS -', m); }
  else { failed++; console.log('  FAIL -', m, extra !== undefined ? ':: ' + JSON.stringify(extra).slice(0, 500) : ''); }
};

async function call(method, path, { token, body } = {}) {
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  let json = null;
  try { json = await res.json(); } catch { /* empty */ }
  return { status: res.status, body: json, data: json?.data };
}

const login = async (username, password = 'Att@12345') =>
  (await call('POST', '/auth/login', { body: { identifier: username, password } })).data?.token;

const HOUR = 3600000;
/** A wall-clock time in IST (the business timezone). */
const ist = (date, hhmm) => new Date(`${date}T${hhmm}:00+05:30`);
const day = (key) => new Date(`${key}T00:00:00.000Z`);

async function cleanup() {
  await prisma.user.deleteMany({ where: { username: { startsWith: P } } }); // attendance cascades
  await purgeActivityLogs(prisma, { where: { OR: [{ description: { contains: 'ZZA ' } }, { description: { contains: P } }] } });
}

async function makeUser(username, { role = 'employee', joiningDate = '2026-01-01' } = {}) {
  const r = await prisma.role.findUniqueOrThrow({ where: { name: role } });
  return prisma.user.create({
    data: {
      name: `ZZA ${username}`,
      username: P + username,
      email: `${P}${username}@sage.local`,
      passwordHash: await bcrypt.hash('Att@12345', 12),
      roleId: r.id,
      joiningDate: day(joiningDate),
    },
  });
}

(async () => {
  await cleanup();

  const adminToken = await login(process.env.SEED_ADMIN_USERNAME || 'admin', process.env.SEED_ADMIN_PASSWORD);
  if (!adminToken) { console.error('Cannot log in as admin'); process.exit(1); }

  const anu = await makeUser('anu');
  const bala = await makeUser('bala');
  const chitra = await makeUser('chitra');

  const todayRes = await call('GET', '/attendance/daily', { token: adminToken });
  const today = todayRes.data?.date;
  check(/^\d{4}-\d{2}-\d{2}$/.test(today || ''), `admin daily view defaults to today (${today})`);

  // =========================================================================
  console.log('\n[1] Normal login / logout');
  // =========================================================================
  const t1 = await login(P + 'anu');
  let s = await prisma.attendance.findMany({ where: { userId: anu.id } });
  check(s.length === 1 && s[0].sessionStatus === 'open' && !s[0].logoutAt, 'login opens one session');
  check(s[0].workDate.toISOString().slice(0, 10) === today, 'session is dated today in the business timezone', s[0].workDate);

  const meToday = await call('GET', '/attendance/me/today', { token: t1 });
  check(meToday.data?.status === 'active' && meToday.data.sessionCount === 1, 'my today: status active, 1 session', meToday.data);

  // Back-date the login by 2h so the recorded duration is meaningful.
  await prisma.attendance.update({ where: { id: s[0].id }, data: { loginAt: new Date(Date.now() - 2 * HOUR) } });
  const out = await call('POST', '/auth/logout', { token: t1 });
  s = await prisma.attendance.findMany({ where: { userId: anu.id } });
  check(out.status === 200 && s[0].sessionStatus === 'closed' && s[0].logoutAt, 'logout closes the session');
  check(s[0].durationMinutes >= 119 && s[0].durationMinutes <= 121, `working duration recorded (${s[0].durationMinutes} min)`);
  check(out.data?.durationMinutes === s[0].durationMinutes, 'logout response reports the duration');

  const after = await call('GET', '/attendance/me/today', { token: t1 });
  check(after.status === 401 && after.body?.code === 'SESSION_ENDED', 'the logged-out token no longer works');

  const failedLogin = await call('POST', '/auth/login', { body: { identifier: P + 'anu', password: 'wrong-password' } });
  const countAfterFail = await prisma.attendance.count({ where: { userId: anu.id } });
  check(failedLogin.status === 401 && countAfterFail === 1, 'a failed login records no attendance');

  // =========================================================================
  console.log('\n[2] Multiple sessions');
  // =========================================================================
  const laptop = await login(P + 'bala');
  const phone = await login(P + 'bala');
  let bs = await prisma.attendance.findMany({ where: { userId: bala.id }, orderBy: { id: 'asc' } });
  check(bs.length === 2 && bs.every((x) => x.sessionStatus === 'open'), 'two logins open two concurrent sessions');

  await call('POST', '/auth/logout', { token: laptop });
  bs = await prisma.attendance.findMany({ where: { userId: bala.id }, orderBy: { id: 'asc' } });
  check(bs[0].sessionStatus === 'closed' && bs[1].sessionStatus === 'open', 'logging out one device closes only that session');
  const phoneStill = await call('GET', '/attendance/me/today', { token: phone });
  check(phoneStill.status === 200 && phoneStill.data.status === 'active', 'the other device stays logged in');
  await call('POST', '/auth/logout', { token: phone });

  // Overlapping history on a past day: 09:00-11:00 and 10:00-12:00 overlap,
  // 13:00-14:00 is separate. Union = 3h + 1h = 240 min (not 300).
  const pastDay = '2026-07-14';
  await prisma.attendance.createMany({
    data: [
      { userId: bala.id, workDate: day(pastDay), loginAt: ist(pastDay, '09:00'), logoutAt: ist(pastDay, '11:00'), durationMinutes: 120, sessionStatus: 'closed' },
      { userId: bala.id, workDate: day(pastDay), loginAt: ist(pastDay, '10:00'), logoutAt: ist(pastDay, '12:00'), durationMinutes: 120, sessionStatus: 'closed' },
      { userId: bala.id, workDate: day(pastDay), loginAt: ist(pastDay, '13:00'), logoutAt: ist(pastDay, '14:00'), durationMinutes: 60, sessionStatus: 'closed' },
    ],
  });
  const dailyPast = await call('GET', `/attendance/daily?date=${pastDay}`, { token: adminToken });
  const balaRow = dailyPast.data?.rows?.find((r) => r.user.id === bala.id);
  check(balaRow?.sessionCount === 3, 'daily view: 3 sessions for the day');
  check(balaRow?.workedMinutes === 240, 'overlapping sessions are not double-counted (240 min, not 300)', balaRow?.workedMinutes);
  check(balaRow?.status === 'present', 'status present');
  check(new Date(balaRow.firstLoginAt).getTime() === ist(pastDay, '09:00').getTime()
    && new Date(balaRow.lastLogoutAt).getTime() === ist(pastDay, '14:00').getTime(), 'first login 09:00, last logout 14:00');

  // =========================================================================
  console.log('\n[3] Missed logout');
  // =========================================================================
  // Chitra logged in 2 days ago, was last active 3h later, and never logged out.
  const twoDaysAgo = new Date(Date.now() - 2 * 24 * HOUR);
  const abandoned = await prisma.attendance.create({
    data: {
      userId: chitra.id,
      loginAt: twoDaysAgo,
      workDate: day(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(twoDaysAgo)),
      sessionStatus: 'open',
    },
  });
  await prisma.$executeRaw`UPDATE attendance SET updated_at = ${new Date(twoDaysAgo.getTime() + 3 * HOUR)} WHERE id = ${abandoned.id}`;

  // A recent open session (1h old, token still valid) must be left alone.
  const recent = await prisma.attendance.create({
    data: { userId: anu.id, loginAt: new Date(Date.now() - HOUR), workDate: day(today), sessionStatus: 'open' },
  });

  const t3 = await login(P + 'chitra'); // next login settles her abandoned session
  const closed = await prisma.attendance.findUnique({ where: { id: abandoned.id } });
  check(closed.sessionStatus === 'auto_closed', 'abandoned session is auto-closed on next login');
  check(Math.abs(closed.logoutAt.getTime() - (twoDaysAgo.getTime() + 3 * HOUR)) < 1000,
    'logout time = last recorded activity (3h after login), not token expiry');
  check(closed.durationMinutes === 180, `duration capped at real activity (180 min, got ${closed.durationMinutes})`);
  check(/Auto-closed/.test(closed.notes || ''), 'auto-close reason noted on the session');

  const recentAfter = await prisma.attendance.findUnique({ where: { id: recent.id } });
  check(recentAfter.sessionStatus === 'open', 'a recent open session with a still-valid token is NOT auto-closed');

  // Sweep without the user logging in: a stale session for Bala on another day.
  const balaStale = await prisma.attendance.create({
    data: { userId: bala.id, loginAt: new Date(Date.now() - 30 * HOUR), workDate: day(today), sessionStatus: 'open' },
  });
  await prisma.$executeRaw`UPDATE attendance SET updated_at = ${new Date(Date.now() - 29 * HOUR)} WHERE id = ${balaStale.id}`;
  await call('GET', '/attendance/sessions', { token: adminToken });
  const swept = await prisma.attendance.findUnique({ where: { id: balaStale.id } });
  check(swept.sessionStatus === 'auto_closed' && swept.durationMinutes === 60, 'admin reads sweep stale sessions too (60 min of activity)', swept);

  const chitraMonth = await call('GET', `/attendance/users/${chitra.id}?month=${closed.workDate.toISOString().slice(0, 7)}`, { token: adminToken });
  const missedDay = chitraMonth.data?.days?.find((d) => d.date === closed.workDate.toISOString().slice(0, 10));
  check(missedDay?.status === 'missed_logout' && missedDay.missedLogouts === 1, 'day is flagged missed_logout', missedDay);

  // Admin correction.
  const correctedLogout = new Date(twoDaysAgo.getTime() + 8 * HOUR).toISOString();
  const fix = await call('PATCH', `/attendance/sessions/${abandoned.id}`, {
    token: adminToken,
    body: { logoutAt: correctedLogout, notes: 'Employee confirmed they left at 6pm.' },
  });
  check(fix.status === 200 && fix.data.session.sessionStatus === 'closed' && fix.data.session.durationMinutes === 480,
    'admin corrects the logout: status closed, duration 480', fix.body);
  check(/Corrected by/.test(fix.data?.session?.notes || '') && /auto_closed/.test(fix.data?.session?.notes || ''), 'correction is audited in the notes');

  for (const [label, body] of [
    ['before login', { logoutAt: new Date(twoDaysAgo.getTime() - HOUR).toISOString() }],
    ['in the future', { logoutAt: new Date(Date.now() + HOUR).toISOString() }],
    ['over 24h', { logoutAt: new Date(twoDaysAgo.getTime() + 30 * HOUR).toISOString() }],
    ['missing', {}],
  ]) {
    const r = await call('PATCH', `/attendance/sessions/${abandoned.id}`, { token: adminToken, body });
    check(r.status === 400, `correction ${label} -> 400`, r.body);
  }

  // =========================================================================
  console.log('\n[4] Different employees');
  // =========================================================================
  const d = await call('GET', `/attendance/daily?date=${today}`, { token: adminToken });
  const row = (u) => d.data.rows.find((r) => r.user.id === u.id);
  check(row(anu)?.status === 'active', 'Anu today: active (her recent session is open)', row(anu));
  check(row(bala)?.status === 'missed_logout', 'Bala today: missed_logout (stale session)', row(bala));
  check(row(chitra)?.status === 'active', 'Chitra today: active (logged in)', row(chitra));
  check(d.data.rows.every((r) => !('passwordHash' in r.user)), 'no password data in rows');

  const anuToken = await login(P + 'anu');
  const anuMe = await call('GET', `/attendance/me?month=${today.slice(0, 7)}`, { token: anuToken });
  check(anuMe.status === 200 && anuMe.data.user.id === anu.id, 'employee sees their own monthly attendance');
  const allSessions = anuMe.data.days.flatMap((x) => x.sessions);
  const anuIds = (await prisma.attendance.findMany({ where: { userId: anu.id }, select: { id: true } })).map((x) => x.id);
  check(allSessions.length > 0 && allSessions.every((x) => anuIds.includes(x.id)), 'only her own sessions are returned');

  for (const path of ['/attendance/daily', '/attendance/monthly', `/attendance/users/${bala.id}`, '/attendance/sessions']) {
    const r = await call('GET', path, { token: anuToken });
    check(r.status === 403, `employee GET ${path.replace(/\d+$/, ':id')} -> 403`);
  }
  const empFix = await call('PATCH', `/attendance/sessions/${recent.id}`, { token: anuToken, body: { logoutAt: new Date().toISOString() } });
  check(empFix.status === 403, 'employee cannot correct sessions (403)');
  const unauth = await call('GET', '/attendance/me');
  check(unauth.status === 401, 'unauthenticated -> 401');

  // =========================================================================
  console.log('\n[5] Monthly filtering');
  // =========================================================================
  // June: Anu 2 days (8h, 6h). July: Anu 1 day (4h). Bala already has 14 July (240 min).
  await prisma.attendance.createMany({
    data: [
      { userId: anu.id, workDate: day('2026-06-10'), loginAt: ist('2026-06-10', '09:00'), logoutAt: ist('2026-06-10', '17:00'), durationMinutes: 480, sessionStatus: 'closed' },
      { userId: anu.id, workDate: day('2026-06-11'), loginAt: ist('2026-06-11', '10:00'), logoutAt: ist('2026-06-11', '16:00'), durationMinutes: 360, sessionStatus: 'closed' },
      { userId: anu.id, workDate: day('2026-07-20'), loginAt: ist('2026-07-20', '09:30'), logoutAt: ist('2026-07-20', '13:30'), durationMinutes: 240, sessionStatus: 'closed' },
    ],
  });

  const june = await call('GET', '/attendance/monthly?month=2026-06', { token: adminToken });
  const july = await call('GET', '/attendance/monthly?month=2026-07', { token: adminToken });
  const mrow = (res, u) => res.data?.rows?.find((r) => r.user.id === u.id);

  check(mrow(june, anu)?.presentDays === 2 && mrow(june, anu).totalMinutes === 840, 'June: Anu 2 days, 840 min', mrow(june, anu));
  check(mrow(july, anu)?.presentDays === 1 && mrow(july, anu).totalMinutes === 240, 'July: Anu 1 day, 240 min (June excluded)', mrow(july, anu));
  check(mrow(june, bala)?.presentDays === 0 && mrow(july, bala)?.presentDays === 1 && mrow(july, bala).totalMinutes === 240,
    'Bala: nothing in June, 14 July in July');
  check(mrow(june, anu).averageMinutesPerDay === 420, 'June average per present day = 420');

  // June 2026 has 30 days; Sundays are 7, 14, 21, 28 -> 26 working days.
  check(mrow(june, anu).offDays === 4 && mrow(june, anu).absentDays === 24, 'June: 4 weekly-off days, 24 absent (26 working - 2 present)', mrow(june, anu));

  const anuJune = await call('GET', `/attendance/users/${anu.id}?month=2026-06`, { token: adminToken });
  check(anuJune.data?.days?.length === 30, 'employee history has every day of June (30)');
  check(anuJune.data.days.find((x) => x.date === '2026-06-10')?.workedMinutes === 480, '10 June: 480 min');
  check(anuJune.data.days.find((x) => x.date === '2026-06-07')?.status === 'off', '7 June (Sunday): off');
  check(anuJune.data.days.find((x) => x.date === '2026-06-12')?.status === 'absent', '12 June (Friday, no login): absent');
  check(anuJune.data.summary.totalMinutes === 840, 'history summary matches the monthly table');

  const joinedLate = await makeUser('dev', { joiningDate: '2026-06-20' });
  const juneAgain = await call('GET', '/attendance/monthly?month=2026-06', { token: adminToken });
  // 20-30 June: 11 days, Sunday 21 and 28 off -> 9 absent; days before joining are not absent.
  check(mrow(juneAgain, joinedLate)?.absentDays === 9, 'days before the joining date are not counted absent (9, not 24)', mrow(juneAgain, joinedLate));

  const hist = await call('GET', `/attendance/sessions?userId=${anu.id}&from=2026-06-01&to=2026-06-30`, { token: adminToken });
  check(hist.data?.pagination?.total === 2 && hist.data.sessions.every((x) => x.user.id === anu.id), 'login/logout history filtered by employee + date range (2)');
  // Scoped to Bala: other suites leave many auto-closed sessions, which would push this one off the first page.
  const autoOnly = await call('GET', `/attendance/sessions?status=auto_closed&userId=${bala.id}`, { token: adminToken });
  check(autoOnly.data?.sessions?.every((x) => x.sessionStatus === 'auto_closed') && autoOnly.data.sessions.some((x) => x.id === balaStale.id), 'history filtered by status auto_closed');

  for (const bad of ['2026-13', '2026-6', 'june']) {
    const r = await call('GET', `/attendance/monthly?month=${bad}`, { token: adminToken });
    check(r.status === 400, `invalid month "${bad}" -> 400`);
  }

  await cleanup();
  console.log(`\n================  ${passed} passed, ${failed} failed  ================\n`);
  if (failed) process.exitCode = 1;
})()
  .catch(async (e) => {
    console.error('UNEXPECTED:', e);
    process.exitCode = 1;
    await cleanup().catch(() => {});
  })
  .finally(() => prisma.$disconnect());
