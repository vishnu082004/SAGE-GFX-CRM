const authService = require('../services/auth.service');
const attendance = require('../services/attendance.service');
const asyncHandler = require('../utils/asyncHandler');
const { ok } = require('../utils/response');

/** POST /api/auth/login — shared by admins and employees. */
const login = asyncHandler(async (req, res) => {
  const { identifier, password } = req.body;
  const result = await authService.login({ identifier, password });

  return ok(res, result, 'Login successful');
});

/**
 * POST /api/auth/logout
 *
 * Closes the attendance session this token belongs to (recording the logout
 * time and working duration). Because `authenticate` rejects tokens whose
 * session is closed, the token stops working server-side at this point — even
 * a copy of it held elsewhere.
 */
const logout = asyncHandler(async (req, res) => {
  const session = await attendance.closeSession(req.user.id, req.sessionId);
  return ok(
    res,
    { userId: req.user.id, durationMinutes: session?.durationMinutes ?? null },
    'Logged out successfully'
  );
});

/** GET /api/auth/me — current user, resolved from the database each call. */
const me = asyncHandler(async (req, res) => {
  return ok(res, { user: req.user }, 'Current user');
});

/**
 * GET /api/auth/admin-check
 *
 * Exists so the admin-only path through authorize() is exercised and testable
 * while Phase 3 is authentication-only. The real admin resources (users,
 * clients, reports) mount behind the same middleware in later phases.
 */
const adminCheck = asyncHandler(async (req, res) => {
  return ok(res, { role: req.user.role.name }, 'Admin access confirmed');
});

module.exports = { login, logout, me, adminCheck };
