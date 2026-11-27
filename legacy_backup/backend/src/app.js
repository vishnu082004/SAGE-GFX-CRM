const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');

const env = require('./config/env');
const { connectDatabase, disconnectDatabase } = require('./config/database');
const apiRouter = require('./routes');
const { errorHandler, notFoundHandler } = require('./middleware/errorHandler');

function rateLimitHandler(message) {
  return (req, res) => {
    const resetTime = req.rateLimit?.resetTime;
    const retryAfter = resetTime instanceof Date
      ? Math.max(1, Math.ceil((resetTime.getTime() - Date.now()) / 1000))
      : 15 * 60;
    res.setHeader('Retry-After', String(retryAfter));
    res.status(429).json({
      success: false,
      message: `${message} Try again in ${retryAfter} seconds.`,
      retryAfterSeconds: retryAfter,
      data: null,
    });
  };
}

const app = express();

// Behind a reverse proxy (nginx, a load balancer) the client IP is in
// X-Forwarded-For. Without this every request shares the proxy's IP and the
// rate limits apply to everyone at once; set TRUST_PROXY only when a proxy
// really is in front, or clients could spoof their IP to dodge the limits.
if (env.trustProxy) app.set('trust proxy', env.trustProxy);

// --- Security & parsing middleware ---
app.use(helmet({ referrerPolicy: { policy: 'no-referrer' } }));
app.use(
  cors({
    // Exact-match allowlist. Unknown origins (including "null") get no CORS
    // headers at all, so browsers block their scripts from reading responses.
    origin(origin, callback) {
      callback(null, Boolean(origin) && env.corsOrigins.includes(origin));
    },
    // Auth is a bearer token, not a cookie, so credentialed CORS is not needed.
    credentials: false,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Authorization', 'Content-Type'],
    exposedHeaders: ['Content-Disposition'],
    maxAge: 600,
  })
);
// API responses carry personal and business data: never store them in
// browser, proxy or shared caches.
app.use('/api', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
  next();
});
// Request context (client IP) for activity log entries written deeper in the stack.
app.use(require('./utils/requestContext').middleware);
app.use(express.json({ limit: '2mb' }));
// The API only accepts JSON; form bodies are parsed flat (no nested objects).
app.use(express.urlencoded({ extended: false, limit: '100kb' }));

// Basic global rate limit — tightened per-route (e.g. /auth/login) in Phase 3.
app.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    // Localhost and local reverse proxies funnel development requests through
    // one IP. This larger development-only ceiling avoids starving normal UI
    // navigation; the production cap remains env.rateLimitMax (default 300).
    max: env.nodeEnv === 'development' ? env.developmentRateLimitMax : env.rateLimitMax,
    // Login has dedicated failed-attempt protection below. Counting it here
    // would make successful logins consume the same shared API bucket.
    skip: (req) => req.path === '/api/auth/login',
    // Same envelope as every other error, so the frontend can show the message
    // instead of failing to parse a plain-text body.
    handler: rateLimitHandler('Too many requests. Please slow down.'),
    standardHeaders: true,
    legacyHeaders: false,
  })
);

// --- Routes ---
app.use('/api', apiRouter);

// --- 404 + centralized error handling (must be last) ---
app.use(notFoundHandler);
app.use(errorHandler);

async function start() {
  // Refuses to boot in production on a missing/placeholder signing secret —
  // a guessable secret means anyone can mint an admin token.
  env.assertJwtSecret();
  env.assertAppsScriptSecret();

  let databaseConnected = false;
  try {
    await connectDatabase();
    databaseConnected = true;
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('[startup] Could not connect to MySQL via Prisma:', err.message);
    // eslint-disable-next-line no-console
    console.error('[startup] Check DATABASE_URL in your .env file. Continuing to boot API without DB.');
  }

  try {
    await new Promise((resolve, reject) => {
      const listeningServer = app.listen(env.port, () => resolve(listeningServer));
      listeningServer.once('error', reject);
    });
  } catch (err) {
    const message = err.code === 'EADDRINUSE'
      ? `[startup] Port ${env.port} is already in use. Stop the process using it, then restart the API.`
      : `[startup] Could not listen on port ${env.port}: ${err.message}`;
    // eslint-disable-next-line no-console
    console.error(message);
    if (databaseConnected) await disconnectDatabase().catch(() => {});
    process.exitCode = 1;
    return;
  }

  // Background workers start only after the API successfully owns its port.
  if (databaseConnected) {
    // Periodically auto-closes attendance sessions whose logout was never recorded.
    require('./services/attendance.service').startSweeper();
    // Deadline-approaching and overdue reminders.
    require('./services/notification.service').startSweeper();
    // Keeps the content calendar cache fresh and the Apps Script warm.
    require('./integrations/googleSheets/contentSheetClient').startWarmer();
  }

  // eslint-disable-next-line no-console
  console.log(`[startup] SAGE CRM API listening on http://localhost:${env.port}`);
  // eslint-disable-next-line no-console
  console.log(`[startup] Health check: http://localhost:${env.port}/api/health`);
}

start();

module.exports = app;
