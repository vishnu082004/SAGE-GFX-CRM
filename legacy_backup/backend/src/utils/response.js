/**
 * The single response envelope used by every endpoint:
 *   { success, message, data }
 */
function ok(res, data = null, message = 'OK', status = 200) {
  return res.status(status).json({ success: true, message, data });
}

module.exports = { ok };
