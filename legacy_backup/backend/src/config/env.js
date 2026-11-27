require('dotenv').config();

const PLACEHOLDER_JWT_SECRET = 'replace_with_a_long_random_string';

function required(name, fallback = undefined) {
  const value = process.env[name] ?? fallback;
  if (value === undefined) {
    // Fail loudly at boot rather than silently later — matches the
    // "never expose secrets, never guess config" security requirement.
    // eslint-disable-next-line no-console
    console.warn(`[config] Missing environment variable: ${name}`);
  }
  return value;
}

const nodeEnv = process.env.NODE_ENV || 'development';

function validAppsScriptUrl(value) {
  if (!value) return false;
  try {
    const url = new URL(value);
    const webAppPath = /^\/macros\/s\/[^/]+\/exec$/.test(url.pathname);
    const localTestPath = nodeEnv !== 'production'
      && ['localhost', '127.0.0.1'].includes(url.hostname)
      && url.pathname === '/exec'
      && url.protocol === 'http:';
    return ((url.protocol === 'https:' && url.hostname === 'script.google.com' && webAppPath) || localTestPath)
      && !url.search && !url.hash;
  } catch {
    return false;
  }
}

/** Integer setting where 0 is a meaningful value (so `|| default` would be wrong). */
const intOr = (value, fallback) => {
  const n = parseInt(value, 10);
  return Number.isNaN(n) || n < 0 ? fallback : n;
};
const jwtSecret = required('JWT_SECRET');

/** The Apps Script refuses shared secrets shorter than 32 characters. */
function assertAppsScriptSecret() {
  const secret = process.env.GOOGLE_APPS_SCRIPT_SECRET || '';
  if (!secret || secret.length >= 32) return;
  const message = '[config] GOOGLE_APPS_SCRIPT_SECRET is shorter than 32 characters; the content calendar script will reject it.';
  if (nodeEnv === 'production') throw new Error(`${message} Refusing to start.`);
  // eslint-disable-next-line no-console
  console.warn(`${message} Generate one with: node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`);
}

/**
 * A weak or placeholder signing secret means anyone can mint their own admin
 * token, so this is treated as a hard failure in production and a loud warning
 * in development (where a fresh clone legitimately starts from .env.example).
 */
function assertJwtSecret() {
  const isMissing = !jwtSecret;
  const isPlaceholder = jwtSecret === PLACEHOLDER_JWT_SECRET;
  const isTooShort = !!jwtSecret && jwtSecret.length < 32;

  if (!isMissing && !isPlaceholder && !isTooShort) return;

  const reason = isMissing
    ? 'JWT_SECRET is not set'
    : isPlaceholder
      ? 'JWT_SECRET is still the .env.example placeholder'
      : 'JWT_SECRET is shorter than 32 characters';
  const fix =
    'Generate one with: node -e "console.log(require(\'crypto\').randomBytes(48).toString(\'hex\'))"';

  if (nodeEnv === 'production') {
    throw new Error(`[config] ${reason}. Refusing to start. ${fix}`);
  }
  // eslint-disable-next-line no-console
  console.warn(`[config] WARNING: ${reason}. ${fix}`);
}

module.exports = {
  nodeEnv,
  port: parseInt(process.env.PORT, 10) || 5000,
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5173',
  // Browser origins allowed to call the API. FRONTEND_URL plus any extra
  // comma-separated CORS_ORIGINS (e.g. a staging site). Exact matches only.
  corsOrigins: [process.env.FRONTEND_URL || 'http://localhost:5173', ...(process.env.CORS_ORIGINS || '').split(',')]
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean),
  // Express "trust proxy" (e.g. 1 for one proxy hop). Unset = not behind a proxy.
  trustProxy: (() => {
    const v = (process.env.TRUST_PROXY || '').trim();
    if (!v || v === 'false') return false;
    return /^\d+$/.test(v) ? parseInt(v, 10) : v;
  })(),
  databaseUrl: required('DATABASE_URL'),
  jwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '8h',
  bcryptSaltRounds: parseInt(process.env.BCRYPT_SALT_ROUNDS, 10) || 12,
  // Production's global cap remains 300 unless explicitly configured.
  rateLimitMax: parseInt(process.env.RATE_LIMIT_MAX, 10) || 300,
  developmentRateLimitMax: parseInt(process.env.DEVELOPMENT_RATE_LIMIT_MAX, 10) || 1500,
  // Keep a per-IP ceiling as well as the tighter per-IP/account failed-login cap.
  loginRateLimitMax: parseInt(process.env.LOGIN_RATE_LIMIT_MAX, 10) || 10,
  loginRateLimitIpMax: parseInt(process.env.LOGIN_RATE_LIMIT_IP_MAX, 10) || 100,
  // Short windows are available only to automated NODE_ENV=test integration tests.
  loginRateLimitWindowMs: nodeEnv === 'test' && Number.isFinite(parseInt(process.env.LOGIN_RATE_LIMIT_WINDOW_MS, 10))
    ? Math.max(100, parseInt(process.env.LOGIN_RATE_LIMIT_WINDOW_MS, 10))
    : 15 * 60 * 1000,
  // Attendance dates are calendar days in this timezone, not UTC.
  businessTimezone: process.env.BUSINESS_TIMEZONE || 'Asia/Kolkata',
  // Weekday numbers (0 = Sunday) that are not counted as absent. Comma-separated.
  weeklyOffDays: (process.env.WEEKLY_OFF_DAYS ?? '0')
    .split(',')
    .map((v) => parseInt(v.trim(), 10))
    .filter((n) => n >= 0 && n <= 6),
  googleAppsScriptUrl: process.env.GOOGLE_APPS_SCRIPT_URL || '',
  googleAppsScriptUrlValid: validAppsScriptUrl(process.env.GOOGLE_APPS_SCRIPT_URL || ''),
  googleAppsScriptSecret: process.env.GOOGLE_APPS_SCRIPT_SECRET || '',
  // Apps Script regularly needs 5-30 s when it has been idle.
  googleAppsScriptTimeoutMs: (() => {
    const configured = parseInt(process.env.GOOGLE_APPS_SCRIPT_TIMEOUT_MS, 10);
    return Math.min(120000, Math.max(1000, Number.isFinite(configured) && configured > 0 ? configured : 45000));
  })(),
  // Content sheet cache (see contentSheetClient.js). 0 disables caching.
  contentSheetCacheMs: intOr(process.env.CONTENT_SHEET_CACHE_MS, 60000),
  contentSheetMaxStaleMs: intOr(process.env.CONTENT_SHEET_MAX_STALE_MS, 30 * 60000),
  // Background re-read that keeps the cache fresh and the script warm. 0 disables.
  contentSheetRefreshMs: intOr(process.env.CONTENT_SHEET_REFRESH_MS, 4 * 60000),
  // Departments whose employees can be assigned production (graphic design,
  // video and reel editing).
  productionDepartments: (process.env.PRODUCTION_DEPARTMENTS || 'Designing,Cinematographer')
    .split(',')
    .map((d) => {
      const name = d.trim().toLowerCase();
      if (['design', 'graphic design'].includes(name)) return 'designing';
      if (['video / reel editing', 'video editing', 'video and reel editing', 'video & reel editing'].includes(name)) return 'cinematographer';
      return name;
    })
    .filter(Boolean),
  // Departments whose employees manage the content calendar (besides admins).
  contentManagerDepartments: (process.env.CONTENT_MANAGER_DEPARTMENTS || 'SMM')
    .split(',')
    .map((d) => d.trim().toLowerCase())
    .filter(Boolean),
  assertJwtSecret,
  assertAppsScriptSecret,
};
