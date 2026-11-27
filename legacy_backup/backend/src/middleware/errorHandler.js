/**
 * Standard error shape for the whole API, matching the response envelope
 * used by every route:
 *   { success: false, message: "...", data: null }
 *
 * Errors raised deliberately (ApiError) carry a safe, user-facing message and
 * are shown as-is. Anything else is an unexpected fault whose message may
 * contain internals (SQL, Prisma query dumps, file paths), so the client only
 * ever gets a generic message — in every environment, because NODE_ENV is
 * easy to leave unset on a server. Full details go to the server log.
 */

/** Body-parser failures are the client's fault and safe to describe generically. */
const PARSER_ERRORS = {
  'entity.parse.failed': [400, 'Request body is not valid JSON', 'INVALID_JSON'],
  'entity.too.large': [413, 'Request body is too large', 'PAYLOAD_TOO_LARGE'],
  'request.aborted': [400, 'Request was aborted', 'REQUEST_ABORTED'],
  'encoding.unsupported': [415, 'Unsupported request encoding', 'UNSUPPORTED_ENCODING'],
  'charset.unsupported': [415, 'Unsupported request charset', 'UNSUPPORTED_CHARSET'],
  'parameters.too.many': [413, 'Too many parameters', 'PAYLOAD_TOO_LARGE'],
};

// Keeps request URLs in log lines short and on one line.
const safeUrl = (req) => String(req.originalUrl || '').replace(/[\r\n]/g, '').slice(0, 300);

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  const parser = PARSER_ERRORS[err.type];

  if (err.expected === true) {
    // Routine, handled outcomes (bad password, missing token) — one line, no
    // stack, so real faults stay visible in the log.
    // eslint-disable-next-line no-console
    console.warn(`[auth/api] ${req.method} ${safeUrl(req)} -> ${err.status} ${err.message}`);
    const body = { success: false, message: err.message, data: null };
    if (err.code) body.code = err.code;
    return res.status(err.status).json(body);
  }

  if (parser) {
    const [status, message, code] = parser;
    // eslint-disable-next-line no-console
    console.warn(`[api] ${req.method} ${safeUrl(req)} -> ${status} ${code}`);
    return res.status(status).json({ success: false, message, code, data: null });
  }

  // Prisma initialization errors mean the API process is alive but cannot use
  // its database (for example invalid credentials or an unavailable MySQL
  // server). Report service unavailability instead of a misleading generic
  // server fault so the login UI points to the database connection.
  if (err.name === 'PrismaClientInitializationError' || ['P1000', 'P1001', 'P1002', 'P1017'].includes(err.errorCode)) {
    // eslint-disable-next-line no-console
    console.error(`[database] ${req.method} ${safeUrl(req)} -> MySQL unavailable`, err.message);
    return res.status(503).json({
      success: false,
      message: 'The CRM database is unavailable. Check the backend database connection and credentials.',
      code: 'DATABASE_UNAVAILABLE',
      data: null,
    });
  }

  const prismaColumn = String(err.meta?.column || '');
  if (err.code === 'P2022' && /content\./i.test(prismaColumn)) {
    // eslint-disable-next-line no-console
    console.error(`[database] ${req.method} ${safeUrl(req)} -> Content Calendar schema is out of date`, err);
    return res.status(503).json({
      success: false,
      message: 'The Content Calendar database schema is out of date. Apply the pending Content Calendar migration, then restart the backend.',
      code: 'CONTENT_SCHEMA_OUT_OF_SYNC',
      data: null,
    });
  }
  if (err.code === 'P2020' && (err.meta?.modelName === 'Content' || /content\./i.test(prismaColumn))) {
    // eslint-disable-next-line no-console
    console.error(`[database] ${req.method} ${safeUrl(req)} -> Content Calendar value is out of range`, err);
    return res.status(502).json({
      success: false,
      message: 'Google Sheets returned a Content Calendar value outside its supported range. No invalid row was synchronized.',
      code: 'CONTENT_SHEET_VALUE_OUT_OF_RANGE',
      data: null,
    });
  }

  // eslint-disable-next-line no-console
  console.error(`[error] ${req.method} ${safeUrl(req)} ->`, err);
  const status = Number.isInteger(err.status) && err.status >= 400 && err.status < 500 ? err.status : 500;
  return res.status(status).json({
    success: false,
    message: status === 500 ? 'Internal server error' : 'The request could not be processed',
    data: null,
  });
}

function notFoundHandler(req, res) {
  // The method and a trimmed path only; the full URL (and its query string,
  // which could hold a mistakenly-sent token) is not echoed back.
  res.status(404).json({
    success: false,
    message: `Route not found: ${req.method} ${String(req.path || '').slice(0, 200)}`,
    data: null,
  });
}

module.exports = { errorHandler, notFoundHandler };
