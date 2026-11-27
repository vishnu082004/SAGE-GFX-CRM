const { AsyncLocalStorage } = require('async_hooks');

/**
 * Per-request context (client IP) available anywhere in the call chain without
 * threading `req` through every service. Used to stamp activity log entries.
 */
const storage = new AsyncLocalStorage();

function middleware(req, res, next) {
  storage.run({ ip: normaliseIp(req.ip || req.socket?.remoteAddress) }, next);
}

function current() {
  return storage.getStore() || {};
}

/** "::ffff:127.0.0.1" -> "127.0.0.1"; capped to the column width. */
function normaliseIp(ip) {
  if (!ip) return null;
  const v = String(ip).replace(/^::ffff:/, '');
  return v.slice(0, 45);
}

module.exports = { middleware, current };
