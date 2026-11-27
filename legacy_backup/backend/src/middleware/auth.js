const authService = require('../services/auth.service');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');

function extractBearerToken(req) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');

  if (!token || scheme.toLowerCase() !== 'bearer') return null;
  return token.trim() || null;
}

/**
 * Rejects the request unless it carries a valid, unexpired token belonging to
 * an existing active user. On success `req.user` holds the freshly-read
 * database record — handlers must use that, never claims from the raw token.
 */
const authenticate = asyncHandler(async (req, res, next) => {
  const token = extractBearerToken(req);

  if (!token) {
    throw ApiError.unauthorized('Authentication required', 'NO_TOKEN');
  }

  const { user, sessionId } = await authService.resolveUserFromToken(token);
  req.user = user;
  req.sessionId = sessionId;
  next();
});

/**
 * Role gate. This is the real authorization boundary — the frontend hiding a
 * button is a UX convenience and is never trusted.
 *
 *   router.get('/users', authenticate, authorize('admin'), handler)
 */
function authorize(...allowedRoles) {
  const allowed = allowedRoles.flat().map((r) => String(r).toLowerCase());

  return function authorizeMiddleware(req, res, next) {
    // Defensive: authorize() is meaningless without authenticate() in front of
    // it, and silently allowing the request would be the dangerous failure.
    if (!req.user) {
      return next(ApiError.unauthorized('Authentication required', 'NO_TOKEN'));
    }
    if (allowed.length === 0) return next();

    const role = String(req.user.role?.name || '').toLowerCase();
    if (!allowed.includes(role)) {
      return next(
        ApiError.forbidden(
          'You do not have permission to access this resource',
          'INSUFFICIENT_ROLE'
        )
      );
    }

    return next();
  };
}

module.exports = { authenticate, authorize, extractBearerToken };
