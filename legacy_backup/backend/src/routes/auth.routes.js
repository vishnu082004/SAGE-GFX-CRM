const { Router } = require('express');
const rateLimit = require('express-rate-limit');
const crypto = require('crypto');
const ipaddr = require('ipaddr.js');

const env = require('../config/env');
const controller = require('../controllers/auth.controller');
const validate = require('../middleware/validate');
const { authenticate, authorize } = require('../middleware/auth');
const { loginSchema } = require('../validators/auth.validator');
const { credentialSchema } = require('../validators/user.validator');
const userService = require('../services/user.service');
const asyncHandler = require('../utils/asyncHandler');
const { ok } = require('../utils/response');

const router = Router();

function cooldownHandler(message) {
  return (req, res) => {
    const resetTime = req.rateLimit?.resetTime;
    const retryAfter = resetTime instanceof Date
      ? Math.max(1, Math.ceil((resetTime.getTime() - Date.now()) / 1000))
      : Math.ceil(env.loginRateLimitWindowMs / 1000);
    res.setHeader('Retry-After', String(retryAfter));
    res.status(429).json({
      success: false,
      message: `${message} Try again in ${retryAfter} seconds.`,
      retryAfterSeconds: retryAfter,
      data: null,
    });
  };
}

// Failed logins are limited per source IP and also per IP/identifier pair.
// This preserves an IP-wide brute-force ceiling without letting a few typos by
// one user exhaust the smaller login budget for everyone behind a shared NAT.
const loginIpLimiter = rateLimit({
  windowMs: env.loginRateLimitWindowMs,
  max: env.loginRateLimitIpMax,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  handler: cooldownHandler('Too many failed login attempts from this network.'),
});

const loginAccountLimiter = rateLimit({
  windowMs: env.loginRateLimitWindowMs,
  max: env.loginRateLimitMax,
  keyGenerator(req) {
    const identifier = typeof req.body?.identifier === 'string'
      ? req.body.identifier.trim().toLowerCase().slice(0, 150)
      : '';
    const digest = crypto.createHash('sha256').update(identifier).digest('hex');
    return `${normalizedIpKey(req.ip)}:${digest}`;
  },
  standardHeaders: true,
  legacyHeaders: false,
  // Successful logins do not consume the failed-attempt budget.
  skipSuccessfulRequests: true,
  handler: cooldownHandler('Too many failed attempts for this account from this network.'),
});

function normalizedIpKey(value) {
  try {
    const address = ipaddr.process(value);
    if (address.kind() === 'ipv6') {
      // Match the standard IPv6 /56 grouping used by current rate-limiters,
      // preventing address rotation inside a subnet from bypassing the cap.
      const bytes = address.toByteArray();
      for (let index = 7; index < bytes.length; index += 1) bytes[index] = 0;
      return `ipv6:${new ipaddr.IPv6(bytes).toNormalizedString()}/56`;
    }
    return `ipv4:${address.toString()}`;
  } catch {
    return 'unknown-ip';
  }
}

router.post('/login', loginIpLimiter, loginAccountLimiter, validate(loginSchema), controller.login);
router.post('/credential-setup', validate(credentialSchema), asyncHandler(async (req, res) => {
  const { token, password, purpose } = req.body;
  return ok(res, await userService.completeCredentialSetup({ token, password, purpose }), 'Password set');
}));
router.post('/logout', authenticate, controller.logout);
router.get('/me', authenticate, controller.me);
router.get('/admin-check', authenticate, authorize('admin'), controller.adminCheck);

module.exports = router;
