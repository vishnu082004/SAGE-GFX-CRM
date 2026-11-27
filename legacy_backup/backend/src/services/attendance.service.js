const jwt = require('jsonwebtoken');

const env = require('../config/env');
const { prisma } = require('../config/database');
const ApiError = require('../utils/ApiError');
const activity = require('./activity.service');
const { parsePaging, buildPagination } = require('../utils/pagination');

/**
 * Attendance is recorded from authentication events, never entered by hand:
 *
 *   login   -> a session row is opened and its id travels in the JWT (`sid`)
 *   request -> the session's last-activity time is refreshed (throttled)
 *   logout  -> that exact session is closed and its token stops working
 *
 * MISSED LOGOUTS. A session cannot outlive the token that opened it, so once
 * the token lifetime has passed an open session is certainly abandoned. It is
 * then closed as `auto_closed` with its logout time set to the LAST RECORDED
 * ACTIVITY — not the token expiry — so someone who closed the laptop at 1pm is
 * not credited until 9pm. Admins can correct the time afterwards.
 *
 * MULTIPLE SESSIONS. Two devices open at once produce overlapping sessions.
 * Worked time per day is the union of the intervals, so overlap is not counted
 * twice.
 */

const ACTIVITY_THROTTLE_MS = 5 * 60 * 1000;
const SWEEP_INTERVAL_MS = 15 * 60 * 1000;

// Exact token lifetime, read from a real signed token so it always matches
// JWT_EXPIRES_IN in whatever format it is written ("8h", "480m", "1d").
const SESSION_MAX_MS = (() => {
  const probe = jwt.decode(jwt.sign({}, 'lifetime-probe', { expiresIn: env.jwtExpiresIn }));
  return (probe.exp - probe.iat) * 1000;
})();

// ---------------------------------------------------------------------------
// Business calendar
// ---------------------------------------------------------------------------

/** YYYY-MM-DD of an instant, in the business timezone. */
function businessDateKey(instant = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: env.businessTimezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(instant);
}

/** DATE columns are stored as UTC midnight of the calendar date. */
const dateFromKey = (key) => new Date(`${key}T00:00:00.000Z`);
const keyFromDate = (d) => new Date(d).toISOString().slice(0, 10);

function daysInMonth(month) {
  const [y, m] = month.split('-').map(Number);
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
}

const weekday = (key) => dateFromKey(key).getUTCDay();

// ---------------------------------------------------------------------------
// Session lifecycle (called from auth)
// ---------------------------------------------------------------------------

async function openSession(userId) {
  // A new login is the natural moment to settle this user's abandoned sessions.
  await closeStaleSessions({ userId });

  const now = new Date();
  return prisma.$transaction(async (tx) => {
    const session = await tx.attendance.create({
      data: {
        userId,
        loginAt: now,
        workDate: dateFromKey(businessDateKey(now)),
        sessionStatus: 'open',
      },
      select: { id: true, loginAt: true, workDate: true, user: { select: { name: true } } },
    });
    await activity.log(tx, {
      userId, action: 'ATTENDANCE_LOGIN', entityType: 'attendance', entityId: session.id,
      description: `${session.user.name} logged in (work date ${businessDateKey(now)})`,
    });
    return session;
  });
}

/**
 * Closes the session a token belongs to. Tokens issued before attendance
 * existed carry no `sid`; for those the user's most recent open session is
 * closed instead.
 */
async function closeSession(userId, sessionId) {
  const session = sessionId
    ? await prisma.attendance.findFirst({ where: { id: sessionId, userId } })
    : await prisma.attendance.findFirst({
        where: { userId, sessionStatus: 'open' },
        orderBy: { loginAt: 'desc' },
      });

  if (!session || session.sessionStatus !== 'open') return null;

  const logoutAt = new Date();
  return prisma.$transaction(async (tx) => {
    const closed = await tx.attendance.update({
      where: { id: session.id },
      data: {
        logoutAt,
        durationMinutes: minutesBetween(session.loginAt, logoutAt),
        sessionStatus: 'closed',
      },
      include: { user: { select: { name: true } } },
    });
    await activity.log(tx, {
      userId, action: 'ATTENDANCE_LOGOUT', entityType: 'attendance', entityId: closed.id,
      description: `${closed.user.name} logged out after ${closed.durationMinutes} min`,
    });
    const { user, ...rest } = closed;
    return rest;
  });
}

/**
 * Ends every open session of a user right now — used when an admin changes
 * their password or deactivates them. Every token is tied to a session, so
 * this signs the user out everywhere; the logout time is accurate (they
 * really were signed out at this moment), not a guessed "missed logout".
 */
async function endUserSessions(userId, reason) {
  const open = await prisma.attendance.findMany({
    where: { userId, sessionStatus: 'open' },
    select: { id: true, loginAt: true, user: { select: { name: true } } },
  });
  const logoutAt = new Date();

  for (const s of open) {
    await prisma.$transaction(async (tx) => {
      const result = await tx.attendance.updateMany({
        where: { id: s.id, sessionStatus: 'open' },
        data: {
          logoutAt,
          durationMinutes: minutesBetween(s.loginAt, logoutAt),
          sessionStatus: 'closed',
          notes: `Signed out: ${reason}.`,
        },
      });
      if (result.count === 1) {
        await activity.log(tx, {
          userId: null, action: 'ATTENDANCE_LOGOUT', entityType: 'attendance', entityId: s.id,
          description: `${s.user.name} was signed out (${reason}) after ${minutesBetween(s.loginAt, logoutAt)} min`,
        });
      }
    });
  }
  return open.length;
}

/**
 * Called by `authenticate` for tokens that carry a session id. Rejects a token
 * whose session has ended (logged out, auto-closed, or closed by an admin), and
 * records activity at most once per throttle window to keep writes cheap.
 */
async function assertSessionActive(sessionId, userId) {
  const session = await prisma.attendance.findFirst({
    where: { id: sessionId, userId },
    select: { id: true, sessionStatus: true, updatedAt: true },
  });

  if (!session || session.sessionStatus !== 'open') {
    throw ApiError.unauthorized('Your session has ended. Please log in again.', 'SESSION_ENDED');
  }

  if (Date.now() - new Date(session.updatedAt).getTime() > ACTIVITY_THROTTLE_MS) {
    // Fire-and-forget: a failed activity write must not fail the user's request.
    prisma.attendance
      .update({ where: { id: session.id }, data: { updatedAt: new Date() } })
      .catch(() => {});
  }
}

/**
 * Auto-closes every open session older than the token lifetime. Idempotent;
 * runs on login, before attendance reads, and on a timer.
 */
async function closeStaleSessions({ userId } = {}) {
  const cutoff = new Date(Date.now() - SESSION_MAX_MS);
  const stale = await prisma.attendance.findMany({
    where: { sessionStatus: 'open', loginAt: { lt: cutoff }, ...(userId ? { userId } : {}) },
    select: { id: true, loginAt: true, updatedAt: true, userId: true, user: { select: { name: true } } },
  });

  for (const s of stale) {
    const login = new Date(s.loginAt).getTime();
    const lastSeen = new Date(s.updatedAt).getTime();
    // Last activity, but never before login and never beyond the token's life.
    const logoutAt = new Date(Math.min(Math.max(lastSeen, login), login + SESSION_MAX_MS));

    // `sessionStatus: 'open'` in the where clause makes this safe against a
    // real logout racing the sweep.
    await prisma.$transaction(async (tx) => {
      const result = await tx.attendance.updateMany({
        where: { id: s.id, sessionStatus: 'open' },
        data: {
          logoutAt,
          durationMinutes: minutesBetween(s.loginAt, logoutAt),
          sessionStatus: 'auto_closed',
          notes: 'Auto-closed: no logout was recorded. Logout time set to the last recorded activity.',
        },
      });
      // Logged by the system (no user) and only if this sweep actually closed it.
      if (result.count === 1) {
        await activity.log(tx, {
          userId: null, action: 'ATTENDANCE_AUTO_CLOSED', entityType: 'attendance', entityId: s.id,
          description: `Missed logout: ${s.user.name}'s session was auto-closed after ${minutesBetween(s.loginAt, logoutAt)} min (last activity)`,
        });
      }
    });
  }

  return stale.length;
}

let sweepTimer = null;
function startSweeper() {
  if (sweepTimer) return;
  const run = () =>
    closeStaleSessions().catch((err) =>
      // eslint-disable-next-line no-console
      console.error('[attendance] stale-session sweep failed:', err.message)
    );
  run();
  sweepTimer = setInterval(run, SWEEP_INTERVAL_MS);
  sweepTimer.unref();
}

// ---------------------------------------------------------------------------
// Aggregation
// ---------------------------------------------------------------------------

function minutesBetween(from, to) {
  return Math.max(0, Math.floor((new Date(to) - new Date(from)) / 60000));
}

/** Total minutes covered by a set of intervals, with overlaps counted once. */
function unionMinutes(intervals) {
  const sorted = intervals
    .map(([s, e]) => [new Date(s).getTime(), new Date(e).getTime()])
    .filter(([s, e]) => e > s)
    .sort((a, b) => a[0] - b[0]);

  let total = 0;
  let curStart = null;
  let curEnd = null;
  for (const [s, e] of sorted) {
    if (curEnd === null || s > curEnd) {
      if (curEnd !== null) total += curEnd - curStart;
      curStart = s;
      curEnd = e;
    } else if (e > curEnd) {
      curEnd = e;
    }
  }
  if (curEnd !== null) total += curEnd - curStart;
  return Math.floor(total / 60000);
}

const SESSION_SELECT = {
  id: true,
  loginAt: true,
  logoutAt: true,
  durationMinutes: true,
  sessionStatus: true,
  workDate: true,
  notes: true,
  updatedAt: true,
};

/**
 * Folds one user's sessions for one calendar day into a daily record.
 *
 * Status:
 *   active          a session is still open
 *   missed_logout   at least one session was auto-closed
 *   present         logged in, every session properly closed
 *   absent          past working day, no sessions
 *   not_logged_in   today, no sessions yet
 *   off             weekly off day with no sessions
 *   upcoming        a future date
 *   not_joined      before the employee's joining date
 */
function summariseDay(key, sessions, { todayKey, joinedKey }) {
  const now = Date.now();
  const worked = unionMinutes(
    sessions.map((s) => [s.loginAt, s.logoutAt || (s.sessionStatus === 'open' ? new Date(now) : s.loginAt)])
  );

  let status;
  if (sessions.length > 0) {
    if (sessions.some((s) => s.sessionStatus === 'open')) status = 'active';
    else if (sessions.some((s) => s.sessionStatus === 'auto_closed')) status = 'missed_logout';
    else status = 'present';
  } else if (key > todayKey) status = 'upcoming';
  else if (joinedKey && key < joinedKey) status = 'not_joined';
  else if (env.weeklyOffDays.includes(weekday(key))) status = 'off';
  else if (key === todayKey) status = 'not_logged_in';
  else status = 'absent';

  const logins = sessions.map((s) => new Date(s.loginAt).getTime());
  const logouts = sessions.filter((s) => s.logoutAt).map((s) => new Date(s.logoutAt).getTime());

  return {
    date: key,
    status,
    sessionCount: sessions.length,
    workedMinutes: worked,
    firstLoginAt: logins.length ? new Date(Math.min(...logins)) : null,
    lastLogoutAt:
      logouts.length && !sessions.some((s) => s.sessionStatus === 'open') ? new Date(Math.max(...logouts)) : null,
    missedLogouts: sessions.filter((s) => s.sessionStatus === 'auto_closed').length,
  };
}

function joinedKeyOf(user) {
  const joined = user.joiningDate || user.createdAt;
  if (!joined) return null;
  // joiningDate is a DATE (UTC midnight); createdAt is an instant.
  return user.joiningDate ? keyFromDate(joined) : businessDateKey(new Date(joined));
}

function groupByDay(sessions) {
  const map = new Map();
  for (const s of sessions) {
    const k = keyFromDate(s.workDate);
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(s);
  }
  return map;
}

const USER_SELECT = {
  id: true,
  name: true,
  employeeCode: true,
  designation: true,
  status: true,
  joiningDate: true,
  createdAt: true,
  department: { select: { id: true, name: true } },
};

const publicUser = ({ joiningDate, createdAt, ...u }) => u;

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

/** One employee, one month: every calendar day plus that month's sessions. */
async function userMonth(userId, month) {
  await closeStaleSessions({ userId });

  const user = await prisma.user.findUnique({ where: { id: userId }, select: USER_SELECT });
  if (!user) throw ApiError.notFound('Employee not found');

  const keys = daysInMonth(month);
  const sessions = await prisma.attendance.findMany({
    where: { userId, workDate: { gte: dateFromKey(keys[0]), lte: dateFromKey(keys[keys.length - 1]) } },
    select: SESSION_SELECT,
    orderBy: { loginAt: 'asc' },
  });

  const byDay = groupByDay(sessions);
  const ctx = { todayKey: businessDateKey(), joinedKey: joinedKeyOf(user) };
  const days = keys.map((k) => ({ ...summariseDay(k, byDay.get(k) || [], ctx), sessions: byDay.get(k) || [] }));

  return { user: publicUser(user), month, summary: monthSummary(days), days: days.reverse() };
}

function monthSummary(days) {
  const count = (s) => days.filter((d) => d.status === s).length;
  const presentDays = days.filter((d) => d.sessionCount > 0).length;
  const totalMinutes = days.reduce((sum, d) => sum + d.workedMinutes, 0);
  return {
    presentDays,
    absentDays: count('absent'),
    offDays: count('off'),
    missedLogoutDays: count('missed_logout'),
    missedLogouts: days.reduce((sum, d) => sum + d.missedLogouts, 0),
    totalMinutes,
    averageMinutesPerDay: presentDays ? Math.round(totalMinutes / presentDays) : 0,
  };
}

/** Everyone's attendance for one date. */
async function daily(dateKey, { departmentId } = {}) {
  await closeStaleSessions();

  const date = dateFromKey(dateKey);
  const sessions = await prisma.attendance.findMany({
    where: { workDate: date },
    select: { ...SESSION_SELECT, userId: true },
    orderBy: { loginAt: 'asc' },
  });
  const sessionUserIds = [...new Set(sessions.map((s) => s.userId))];

  // Active employees, plus anyone inactive now who did work that day.
  const users = await prisma.user.findMany({
    where: {
      OR: [{ status: 'active' }, { id: { in: sessionUserIds } }],
      ...(departmentId ? { departmentId } : {}),
    },
    select: USER_SELECT,
    orderBy: { name: 'asc' },
  });

  const todayKey = businessDateKey();
  const rows = users.map((u) => {
    const own = sessions.filter((s) => s.userId === u.id);
    return {
      user: publicUser(u),
      ...summariseDay(dateKey, own, { todayKey, joinedKey: joinedKeyOf(u) }),
      sessions: own.map(({ userId, ...s }) => s),
    };
  });

  const count = (s) => rows.filter((r) => r.status === s).length;
  return {
    date: dateKey,
    summary: {
      employees: rows.length,
      present: rows.filter((r) => r.sessionCount > 0).length,
      active: count('active'),
      absent: count('absent') + count('not_logged_in'),
      missedLogout: count('missed_logout'),
      totalMinutes: rows.reduce((sum, r) => sum + r.workedMinutes, 0),
    },
    rows,
  };
}

/** Per-employee totals for one month. */
async function monthly(month, { departmentId } = {}) {
  await closeStaleSessions();

  const keys = daysInMonth(month);
  const from = dateFromKey(keys[0]);
  const to = dateFromKey(keys[keys.length - 1]);

  const sessions = await prisma.attendance.findMany({
    where: { workDate: { gte: from, lte: to } },
    select: { ...SESSION_SELECT, userId: true },
  });
  const sessionUserIds = [...new Set(sessions.map((s) => s.userId))];

  const users = await prisma.user.findMany({
    where: {
      OR: [{ status: 'active' }, { id: { in: sessionUserIds } }],
      ...(departmentId ? { departmentId } : {}),
    },
    select: USER_SELECT,
    orderBy: { name: 'asc' },
  });

  const todayKey = businessDateKey();
  const rows = users.map((u) => {
    const byDay = groupByDay(sessions.filter((s) => s.userId === u.id));
    const ctx = { todayKey, joinedKey: joinedKeyOf(u) };
    const days = keys.map((k) => summariseDay(k, byDay.get(k) || [], ctx));
    return { user: publicUser(u), ...monthSummary(days) };
  });

  return { month, rows };
}

/** Raw login/logout history, filterable and paginated. */
async function sessions(query) {
  await closeStaleSessions();

  const paging = parsePaging(query, 25);
  const where = {};
  if (query.userId) where.userId = query.userId;
  if (query.status) where.sessionStatus = query.status;
  if (query.from || query.to) {
    where.workDate = {};
    if (query.from) where.workDate.gte = dateFromKey(query.from);
    if (query.to) where.workDate.lte = dateFromKey(query.to);
  }

  const [total, rows] = await prisma.$transaction([
    prisma.attendance.count({ where }),
    prisma.attendance.findMany({
      where,
      select: { ...SESSION_SELECT, user: { select: { id: true, name: true, employeeCode: true } } },
      orderBy: { loginAt: 'desc' },
      skip: paging.skip,
      take: paging.take,
    }),
  ]);

  return { sessions: rows, pagination: buildPagination(paging, total, rows.length) };
}

/**
 * Admin correction of a session's logout time — the fix for a missed logout
 * whose auto-close time is wrong. The session keeps a note recording who
 * corrected it and what it was before, so the change is auditable.
 */
async function correctSession(id, { logoutAt, notes }, actor) {
  const session = await prisma.attendance.findUnique({ where: { id }, select: SESSION_SELECT });
  if (!session) throw ApiError.notFound('Session not found');

  const logout = new Date(logoutAt);
  if (logout <= new Date(session.loginAt)) {
    throw ApiError.badRequest('Logout time must be after the login time', 'INVALID_LOGOUT_TIME');
  }
  if (logout > new Date()) {
    throw ApiError.badRequest('Logout time cannot be in the future', 'INVALID_LOGOUT_TIME');
  }
  if (logout.getTime() - new Date(session.loginAt).getTime() > 24 * 60 * 60 * 1000) {
    throw ApiError.badRequest('A session cannot be longer than 24 hours', 'INVALID_LOGOUT_TIME');
  }

  const previous = session.logoutAt ? new Date(session.logoutAt).toISOString() : 'none';
  const audit = `Corrected by ${actor.name} on ${new Date().toISOString()} (was ${session.sessionStatus}, logout ${previous}).`;

  return prisma.$transaction(async (tx) => {
    const corrected = await tx.attendance.update({
      where: { id },
      data: {
        logoutAt: logout,
        durationMinutes: minutesBetween(session.loginAt, logout),
        sessionStatus: 'closed',
        notes: [notes, audit].filter(Boolean).join(' ').slice(0, 2000),
      },
      select: { ...SESSION_SELECT, user: { select: { name: true } } },
    });
    await activity.log(tx, {
      userId: actor.id, action: 'ATTENDANCE_CORRECTED', entityType: 'attendance', entityId: id,
      description: `Corrected ${corrected.user.name}'s logout: ${previous} → ${logout.toISOString()} (${corrected.durationMinutes} min)${notes ? ` — ${notes}` : ''}`,
    });
    const { user, ...rest } = corrected;
    return rest;
  });
}

/** Small "today" card for the signed-in user. */
async function myToday(userId) {
  await closeStaleSessions({ userId });
  const todayKey = businessDateKey();
  const own = await prisma.attendance.findMany({
    where: { userId, workDate: dateFromKey(todayKey) },
    select: SESSION_SELECT,
    orderBy: { loginAt: 'asc' },
  });
  return { ...summariseDay(todayKey, own, { todayKey, joinedKey: null }), sessions: own };
}

module.exports = {
  openSession,
  closeSession,
  endUserSessions,
  assertSessionActive,
  closeStaleSessions,
  startSweeper,
  userMonth,
  daily,
  monthly,
  sessions,
  correctSession,
  myToday,
  businessDateKey,
  unionMinutes,
  SESSION_MAX_MS,
};
