const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const env = require('../config/env');
const { prisma } = require('../config/database');
const ApiError = require('../utils/ApiError');
const attendance = require('./attendance.service');
const activity = require('./activity.service');

// Hash of a random value nobody can log in with. When the identifier does not
// exist we still run a bcrypt comparison against this, so "unknown user" and
// "wrong password" take the same amount of time and cannot be told apart by
// timing. Generated at boot (rather than hardcoded) so it always matches the
// configured cost factor and is never a known constant.
const DUMMY_HASH = bcrypt.hashSync(
  require('crypto').randomBytes(32).toString('hex'),
  env.bcryptSaltRounds
);

// Deliberately identical for "no such user" and "wrong password": telling the
// two apart lets an attacker enumerate valid accounts.
const INVALID_CREDENTIALS = 'Invalid username/email or password';

/**
 * Fields safe to return to the client. `passwordHash` is never selected, so it
 * cannot leak through a spread or a forgotten delete.
 */
const PUBLIC_USER_SELECT = {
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
  role: { select: { id: true, name: true } },
  department: { select: { id: true, name: true } },
};

async function hashPassword(plain) {
  return bcrypt.hash(plain, env.bcryptSaltRounds);
}

function signToken(user, sessionId) {
  // Only non-sensitive identity claims go in the token. The role is re-read
  // from the database on every request (see authenticate), so a stale or
  // tampered role claim cannot grant access on its own.
  const payload = {
    sub: user.id,
    username: user.username,
    role: user.role.name,
  };
  // The attendance session this token belongs to. Logging out closes that
  // session, and a token whose session is closed is rejected.
  if (sessionId) payload.sid = sessionId;

  return jwt.sign(payload, env.jwtSecret, {
    algorithm: JWT_ALGORITHM,
    expiresIn: env.jwtExpiresIn,
    issuer: 'sage-crm',
  });
}

// The only algorithm accepted. Pinning it rules out algorithm-confusion tricks
// ("none", or a different HMAC than the one tokens are issued with).
const JWT_ALGORITHM = 'HS256';
const isId = (v) => Number.isSafeInteger(v) && v > 0 && v <= 2147483647;

function verifyToken(token) {
  let payload;
  try {
    payload = jwt.verify(token, env.jwtSecret, { issuer: 'sage-crm', algorithms: [JWT_ALGORITHM] });
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      throw ApiError.unauthorized('Session expired, please log in again', 'TOKEN_EXPIRED');
    }
    throw ApiError.unauthorized('Invalid authentication token', 'TOKEN_INVALID');
  }
  // A correctly signed token is still checked for shape: the user id and the
  // attendance session id must both be real ids. Every token this API issues
  // carries a session, and the session is what logout and admin actions close,
  // so a token without one could never be revoked.
  if (!payload || !isId(payload.sub) || !isId(payload.sid)) {
    throw ApiError.unauthorized('Invalid authentication token', 'TOKEN_INVALID');
  }
  return payload;
}

/**
 * Login is identifier-based: the same endpoint serves admins and employees, and
 * the role comes from the database record, never from the request.
 */
async function login({ identifier, password }) {
  const user = await prisma.user.findFirst({
    where: {
      OR: [{ username: identifier }, { email: identifier }],
    },
    select: {
      id: true,
      username: true,
      passwordHash: true,
      status: true,
      role: { select: { id: true, name: true } },
    },
  });

  if (!user) {
    await bcrypt.compare(password, DUMMY_HASH);
    throw ApiError.unauthorized(INVALID_CREDENTIALS, 'INVALID_CREDENTIALS');
  }

  // Failed attempts are recorded against real accounts only. Unknown usernames
  // are not logged: that would let anyone fill the audit trail with junk, and
  // the log would become a list of guessed usernames.
  const passwordMatches = await bcrypt.compare(password, user.passwordHash);
  if (!passwordMatches) {
    await activity.log(null, {
      userId: user.id, action: 'LOGIN_FAILED', entityType: 'user', entityId: user.id,
      description: `Failed login for ${user.username}: wrong password`,
    });
    throw ApiError.unauthorized(INVALID_CREDENTIALS, 'INVALID_CREDENTIALS');
  }

  // Checked only after the password is proven correct: an attacker should not
  // learn that an account exists but is disabled without knowing the password.
  if (user.status !== 'active') {
    await activity.log(null, {
      userId: user.id, action: 'LOGIN_FAILED', entityType: 'user', entityId: user.id,
      description: `Failed login for ${user.username}: account is inactive`,
    });
    throw ApiError.forbidden(
      'This account is inactive. Contact your administrator.',
      'ACCOUNT_INACTIVE'
    );
  }

  // Attendance is recorded here, on a verified login of an active account —
  // failed attempts never create a session.
  const session = await attendance.openSession(user.id);
  const token = signToken(user, session.id);
  const profile = await getUserById(user.id);

  return { token, expiresIn: env.jwtExpiresIn, user: profile };
}

async function getUserById(id) {
  return prisma.user.findUnique({ where: { id }, select: PUBLIC_USER_SELECT });
}

/**
 * Resolves the caller behind a token. Re-reads the user on every request so a
 * deactivated account or a changed role takes effect immediately, instead of
 * staying valid until the token happens to expire.
 */
async function resolveUserFromToken(token) {
  const payload = verifyToken(token);
  const user = await getUserById(payload.sub);

  if (!user) {
    throw ApiError.unauthorized('Account no longer exists', 'USER_NOT_FOUND');
  }
  if (user.status !== 'active') {
    throw ApiError.forbidden(
      'This account is inactive. Contact your administrator.',
      'ACCOUNT_INACTIVE'
    );
  }

  // The token is only as valid as its attendance session: logout, a password
  // change, deactivation or an admin correction closes the session.
  await attendance.assertSessionActive(payload.sid, user.id);

  return { user, sessionId: payload.sid };
}

module.exports = {
  login,
  getUserById,
  resolveUserFromToken,
  signToken,
  verifyToken,
  hashPassword,
  PUBLIC_USER_SELECT,
};
