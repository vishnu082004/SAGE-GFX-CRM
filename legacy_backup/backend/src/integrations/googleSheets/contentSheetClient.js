const env = require('../../config/env');
const ApiError = require('../../utils/ApiError');

/**
 * The only module that talks to the Google Apps Script web app, and the only
 * one that reads GOOGLE_APPS_SCRIPT_URL / GOOGLE_APPS_SCRIPT_SECRET.
 *
 * Neither value may appear in an error, a log line, or a response: every
 * failure is translated into a generic ApiError here, before it can travel
 * further up.
 *
 * Contract (see google-apps-script/content-calendar/README.md):
 *   POST { secret, action, ...params }  ->  200 { ok, data | error }
 * The web app replies 302 to a googleusercontent URL; fetch follows it.
 */

const SCRIPT_ERROR_MAP = {
  NOT_FOUND: [404, 'Content item not found'],
  INVALID_ID: [400, 'Invalid content ID'],
  VALIDATION: [400, null], // the script's message is safe and specific
  BAD_REQUEST: [502, 'The content calendar rejected the request'],
  BUSY: [503, 'The content calendar is busy. Please try again in a moment.'],
  // A wrong or missing secret is a server misconfiguration, never the user's fault.
  UNAUTHORIZED: [502, 'The content calendar is not configured correctly. Contact the administrator.'],
  SPREADSHEET_NOT_FOUND: [502, null],
  SHEET_NOT_FOUND: [502, null],
  SHEET_INVALID: [502, null],
  // Apps Script's message is included below when present. Keep this fallback
  // only for malformed/legacy errors that omitted one.
  SHEET_ERROR: [502, null],
  CONFLICT: [409, 'This workspace changed elsewhere. Refresh before saving.'],
  WORKSPACE_INVALID: [502, null],
  INVALID_DEPARTMENT: [400, null],
  INVALID_COLUMN: [400, null],
  INVALID_ROW: [400, null],
};

function isConfigured() {
  return Boolean(env.googleAppsScriptUrlValid && env.googleAppsScriptSecret.length >= 32);
}

function configurationStatus() {
  if (!env.googleAppsScriptUrl || !env.googleAppsScriptSecret) return { ok: false, code: 'CONFIG_MISSING' };
  if (!env.googleAppsScriptUrlValid) return { ok: false, code: 'INVALID_WEB_APP_URL' };
  if (env.googleAppsScriptSecret.length < 32) return { ok: false, code: 'CONFIG_MISSING' };
  return { ok: true, code: 'CONFIGURED' };
}

async function call(action, params = {}) {
  if (!isConfigured()) {
    throw ApiError.serviceUnavailable(
      !env.googleAppsScriptUrlValid && env.googleAppsScriptUrl
        ? 'The content calendar URL is invalid. Contact the administrator.'
        : 'The content calendar is not connected yet. Contact the administrator.',
      'CONTENT_CALENDAR_NOT_CONFIGURED'
    );
  }

  const controller = new AbortController();
  const startedAt = Date.now();
  const metrics = { httpStatus: null, appsScriptResponseStatus: null, initialStatus: null, finalStatus: null, finalHost: null, redirects: 0, contentType: null, responseBytes: null, jsonEnvelope: null, appsScriptOk: null, listDataShape: null, returnedRecordCount: null, stage: 'request', durationMs: 0, errorCode: null, errorMessage: null, department: safeDepartment(action, params) };
  const timer = setTimeout(() => controller.abort(), env.googleAppsScriptTimeoutMs);
  let response;
  let payload;
  let stage = 'request';

  try {
    let target = env.googleAppsScriptUrl;
    response = await fetch(target, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ secret: env.googleAppsScriptSecret, action, ...params }),
      redirect: 'manual',
      signal: controller.signal,
    });
    metrics.initialStatus = response.status;

    for (let hop = 0; [301, 302, 303, 307, 308].includes(response.status); hop += 1) {
      if (hop >= 3) throw new TransportError('SHEET_BAD_RESPONSE', 'Google returned too many redirects');
      const location = response.headers.get('location');
      // ContentService uses 302. Never replay a write on 307/308.
      if (!location || ![301, 302, 303].includes(response.status)) {
        throw new TransportError('SHEET_BAD_RESPONSE', 'Google returned an unsupported redirect');
      }
      const next = new URL(location, target);
      const googleTarget = next.protocol === 'https:' && next.hostname === 'script.googleusercontent.com';
      const localEmulatorTarget = env.nodeEnv !== 'production'
        && ['localhost', '127.0.0.1'].includes(next.hostname)
        && next.protocol === 'http:';
      if (!googleTarget && !localEmulatorTarget) {
        throw new TransportError('SHEET_BAD_RESPONSE', 'Google redirected to an unexpected host');
      }
      await response.body?.cancel();
      target = next.href;
      metrics.redirects += 1;
      response = await fetch(target, { method: 'GET', redirect: 'manual', signal: controller.signal });
    }

    metrics.finalStatus = response.status;
    metrics.httpStatus = response.status;
    metrics.finalHost = safeHostname(response.url || target);
    metrics.contentType = (response.headers.get('content-type') || 'unknown').split(';')[0].slice(0, 80);
    if (response.ok) {
      stage = 'response body';
      metrics.stage = stage;
      const text = await readBody(response, controller.signal);
      stage = 'JSON parse';
      metrics.stage = stage;
      metrics.responseBytes = Buffer.byteLength(text, 'utf8');
      try {
        payload = JSON.parse(text);
        metrics.jsonEnvelope = Boolean(payload && typeof payload.ok === 'boolean');
        metrics.appsScriptOk = metrics.jsonEnvelope ? payload.ok : null;
        // Apps Script ContentService cannot set an HTTP error status. The
        // envelope's ok flag is the authoritative operation status.
        metrics.appsScriptResponseStatus = metrics.jsonEnvelope ? (payload.ok ? 'ok' : 'error') : 'invalid';
        if (action === 'list' && payload?.ok === true) {
          metrics.listDataShape = Array.isArray(payload.data) ? 'array' : Array.isArray(payload.data?.items) ? 'legacy-items-object' : 'invalid';
          metrics.returnedRecordCount = Array.isArray(payload.data)
            ? payload.data.length
            : Array.isArray(payload.data?.items) ? payload.data.items.length : null;
        }
      } catch {
        metrics.errorCode = 'SHEET_BAD_RESPONSE';
        throw new ApiError(502, 'Google returned a page instead of the Apps Script JSON response. Check the deployment URL and access settings.', 'SHEET_BAD_RESPONSE');
      }
    }
  } catch (err) {
    metrics.durationMs = Date.now() - startedAt;
    metrics.stage = stage;
    const timedOut = err.name === 'AbortError';
    metrics.errorCode = timedOut ? 'SHEET_TIMEOUT' : (err.code || 'SHEET_UNREACHABLE');
    metrics.errorMessage = timedOut
      ? `Google Apps Script timed out during ${stage}`
      : safeScriptMessage(err.message) || 'Could not reach Google Apps Script';
    log(action, metrics);
    if (err instanceof ApiError) throw err;
    if (err instanceof TransportError) throw new ApiError(502, err.message, err.code);
    throw timedOut
      ? new ApiError(504, `Google Apps Script timed out during ${stage}. Please try again.`, 'SHEET_TIMEOUT')
      : new ApiError(502, 'Could not reach Google Apps Script. Please try again.', 'SHEET_UNREACHABLE');
  } finally {
    clearTimeout(timer);
  }

  metrics.durationMs = Date.now() - startedAt;
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    const httpErrors = {
      401: ['UNAUTHORIZED', 'Google rejected the deployment request. Check web app access and authorization.'],
      403: ['UNAUTHORIZED', 'Google denied access to the deployment or spreadsheet.'],
      404: ['DEPLOYMENT_NOT_FOUND', 'Google could not find this web app deployment.'],
      429: ['GOOGLE_SCRIPT_ERROR', 'Google Apps Script is rate limited. Please retry later.'],
    };
    const [code, message] = httpErrors[response.status] || ['SHEET_HTTP_ERROR', 'Google Apps Script returned an error. Please retry later.'];
    metrics.errorCode = code;
    metrics.errorMessage = message;
    log(action, metrics);
    throw new ApiError(response.status === 429 ? 503 : 502, message, code);
  }

  if (!payload || typeof payload.ok !== 'boolean' || (payload.ok && !Object.prototype.hasOwnProperty.call(payload, 'data'))) {
    metrics.errorCode = 'SHEET_BAD_RESPONSE';
    metrics.errorMessage = 'Google Sheets returned an unexpected response envelope';
    log(action, metrics);
    throw new ApiError(502, 'Google Sheets returned an unexpected response. Contact the administrator.', 'SHEET_BAD_RESPONSE');
  }

  if (!payload.ok) {
    const code = payload.error?.code || 'SHEET_ERROR';
    const scriptMessage = safeScriptMessage(payload.error?.message);
    const unknownWorkspaceAction = action.startsWith('workspace')
      && code === 'BAD_REQUEST'
      && /^Unknown action:\s*workspace(?:List|Get|AddRow|UpdateCell|DeleteRow|AddColumn|UpdateHeader|DeleteColumn|Save)$/.test(String(payload.error?.message || ''));
    if (unknownWorkspaceAction) {
      metrics.errorCode = 'WORKSPACE_DEPLOYMENT_OUTDATED';
      metrics.errorMessage = scriptMessage;
      log(action, metrics);
      throw new ApiError(503, 'The configured Google Apps Script deployment is outdated and does not support the content workspace API. Update the existing deployment with the latest Code.gs and WorkspaceService.gs, then restart the backend.', 'WORKSPACE_DEPLOYMENT_OUTDATED');
    }
    metrics.errorCode = code;
    metrics.errorMessage = scriptMessage || SCRIPT_ERROR_MAP[code]?.[1] || 'Google Apps Script reported an error.';
    log(action, metrics);
    const [status, mappedMessage] = SCRIPT_ERROR_MAP[code] || [502, null];
    const message = scriptMessage || mappedMessage || 'Google Apps Script reported an error.';
    const publicCode = code.startsWith('SHEET_') ? code : `SHEET_${code}`;
    throw new ApiError(status, message, publicCode);
  }

  if (action === 'ping' && (!payload.data || typeof payload.data !== 'object')) {
    metrics.errorCode = 'SHEET_BAD_RESPONSE';
    metrics.errorMessage = 'Google Apps Script returned an invalid ping response';
    log(action, metrics);
    throw new ApiError(502, 'Google Apps Script returned an invalid ping response.', 'SHEET_BAD_RESPONSE');
  }

  let result = payload.data;
  if (action === 'list') {
    // The current Apps Script contract returns data as an array. Accept the
    // prior { items, count } shape as well for backwards compatibility with
    // an already-deployed script while it is being updated.
    const rows = Array.isArray(result) ? result : Array.isArray(result?.items) ? result.items : null;
    if (!rows) {
      metrics.errorCode = 'SHEET_BAD_RESPONSE';
      metrics.errorMessage = 'Google Apps Script returned an invalid content list';
      log(action, metrics);
      throw new ApiError(502, 'Google Apps Script returned an invalid content list. Check its list response.', 'SHEET_BAD_RESPONSE');
    }
    metrics.returnedRecordCount = rows.length;
    result = rows;
  }

  log(action, metrics);
  return result;
}

class TransportError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

function safeHostname(value) {
  try { return new URL(value).hostname; } catch { return 'unknown'; }
}

function safeScriptMessage(message) {
  if (typeof message !== 'string') return null;
  let safe = message;
  for (const sensitive of [env.googleAppsScriptSecret, env.googleAppsScriptUrl]) {
    if (sensitive) safe = safe.replaceAll(sensitive, '[redacted]');
  }
  return safe.replace(/[\r\n\u0000-\u001f]/g, ' ').slice(0, 300);
}

async function readBody(response, signal) {
  if (!response.body) return '';
  if (!response.body.getReader) return response.text();
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  const maxBytes = 8 * 1024 * 1024;
  try {
    while (true) {
      if (signal.aborted) {
        const aborted = new Error('Aborted');
        aborted.name = 'AbortError';
        throw aborted;
      }
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        throw new TransportError('SHEET_RESPONSE_TOO_LARGE', 'Google Apps Script response exceeded the size limit');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const joined = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { joined.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder().decode(joined);
}

function log(action, metrics) {
  // Structured response metadata only; never body, credentials, or URL path.
  // eslint-disable-next-line no-console
  console.warn('[content-sheet]', JSON.stringify({ action, ...metrics }));
}

function safeDepartment(action, params) {
  const workspaceDepartment = params?.workspace?.department;
  const requested = action.startsWith('workspace') ? (params?.department || workspaceDepartment) : null;
  if (!requested) return null;
  const value = String(requested).trim().slice(0, 80);
  if (['video / reel editing', 'video editing', 'video and reel editing'].includes(value.toLowerCase())) return 'Video & Reel Editing';
  return ['SEO', 'SMM', 'Graphic Design', 'Video & Reel Editing'].includes(value) ? value : 'invalid';
}
// ---------------------------------------------------------------------------
// Row cache
//
// Google Apps Script is slow to answer, especially after being idle (a single
// "list" measured 4-27 s). Reading the whole sheet on every calendar view,
// filter change and search keystroke made the page time out. So the last
// sheet read is kept in memory:
//
//   - fresh (younger than CONTENT_SHEET_CACHE_MS): served straight away
//   - stale: served straight away, and a refresh starts in the background
//   - too old (CONTENT_SHEET_MAX_STALE_MS) or none yet: the request waits
//   - "refresh" from the UI: always waits for a fresh read
//
// Writes made through the CRM patch the cache with the row the script
// returns, so the CRM's own changes show immediately. Edits typed directly
// into the sheet appear on the next refresh (background, the Refresh button,
// or the warm-up timer). A read that started before a write is discarded, so
// it can never put back data the write replaced.
// CONTENT_SHEET_CACHE_MS=0 turns caching off (every read goes to Google).
// ---------------------------------------------------------------------------

const cache = { items: null, fetchedAt: 0, version: 0, inflight: null };

function readSheet() {
  if (cache.inflight && cache.inflight.version === cache.version) return cache.inflight.promise;
  const version = cache.version;
  const promise = call('list')
    .then((items) => {
      if (cache.version === version) {
        cache.items = items;
        cache.fetchedAt = Date.now();
      }
      return items;
    })
    .finally(() => {
      if (cache.inflight && cache.inflight.promise === promise) cache.inflight = null;
    });
  cache.inflight = { version, promise };
  return promise;
}

async function list({ fresh = false } = {}) {
  if (!env.contentSheetCacheMs) return call('list');
  if (!isConfigured()) return call('list'); // raises "not configured"

  const age = Date.now() - cache.fetchedAt;
  if (fresh || !cache.items || age > env.contentSheetMaxStaleMs) return readSheet();
  if (age > env.contentSheetCacheMs) readSheet().catch(() => {}); // refresh behind the scenes
  return cache.items;
}

/** One row: from a fresh-enough cache when allowed, otherwise from the sheet. */
async function get(id, { allowCached = false } = {}) {
  if (allowCached && env.contentSheetCacheMs && cache.items && Date.now() - cache.fetchedAt <= env.contentSheetMaxStaleMs) {
    const row = cache.items.find((r) => Number(r.id) === Number(id));
    if (row) return row;
  }
  return call('get', { id });
}

function remember(mutate) {
  cache.version += 1;
  if (cache.items) cache.items = mutate(cache.items);
}

async function create(record, requestId) {
  const row = await call('create', { record, requestId });
  remember((items) => [...items.filter((r) => Number(r.id) !== Number(row.id)), row]);
  return row;
}

async function update(id, record) {
  const row = await call('update', { id, record });
  remember((items) => items.map((r) => (Number(r.id) === Number(row.id) ? row : r)));
  return row;
}

async function remove(id) {
  const result = await call('delete', { id });
  remember((items) => items.filter((r) => Number(r.id) !== Number(id)));
  return result;
}

let warmTimer = null;
/**
 * Re-reads the sheet on a timer so the cache stays fresh and the Apps Script
 * stays warm (a cold script is what makes the first request slow).
 */
function startWarmer() {
  if (warmTimer || !isConfigured() || !env.contentSheetCacheMs || !env.contentSheetRefreshMs) return;
  readSheet().catch(() => {});
  warmTimer = setInterval(() => readSheet().catch(() => {}), env.contentSheetRefreshMs);
  warmTimer.unref();
}

module.exports = {
  isConfigured,
  configurationStatus,
  list,
  get,
  create,
  update,
  remove,
  workspaceList: (department) => call('workspaceList', { department }),
  workspaceGet: (department) => call('workspaceGet', { department }),
  workspaceSave: (workspace) => call('workspaceSave', { workspace }),
  workspaceAction: (action, params) => call(action, params),
  workspaceAddRow: (params) => call('workspaceAddRow', params),
  workspaceUpdateCell: (params) => call('workspaceUpdateCell', params),
  workspaceDeleteRow: (params) => call('workspaceDeleteRow', params),
  workspaceAddColumn: (params) => call('workspaceAddColumn', params),
  workspaceUpdateHeader: (params) => call('workspaceUpdateHeader', params),
  workspaceDeleteColumn: (params) => call('workspaceDeleteColumn', params),
  startWarmer,
  ping: () => call('ping'),
  async diagnose() {
    const config = configurationStatus();
    if (!config.ok) return { ...config, spreadsheet: 'not_checked' };
    try {
      const result = await call('ping');
      return { ok: true, code: 'CONNECTION_SUCCESS', spreadsheet: result };
    } catch (err) {
      const rawCode = String(err.code || 'GOOGLE_SCRIPT_ERROR').replace(/^SHEET_/, '');
      const code = rawCode === 'BAD_RESPONSE'
        ? 'GOOGLE_REDIRECT_ERROR'
        : ['HTTP_ERROR', 'SHEET_ERROR'].includes(rawCode) ? 'GOOGLE_SCRIPT_ERROR' : rawCode;
      return { ok: false, code, message: safeScriptMessage(err.message), spreadsheet: 'not_verified' };
    }
  },
};
