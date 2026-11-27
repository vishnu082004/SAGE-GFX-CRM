/** Shared helpers: responses, validation, and record mapping. */

function success_(data) {
  return { ok: true, data: data };
}

function failure_(code, message) {
  return { ok: false, error: { code: code, message: message } };
}

function jsonResponse_(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(ContentService.MimeType.JSON);
}

function appError_(code, message) {
  var err = new Error(message);
  err.appCode = code;
  return err;
}

/**
 * Constant-time comparison against the SHARED_SECRET script property. An unset
 * property rejects everything, so a half-configured deployment is closed, not open.
 */
function isAuthorised_(provided) {
  var expected = PropertiesService.getScriptProperties().getProperty('SHARED_SECRET');
  if (!expected || expected.length < 32 || typeof provided !== 'string' || provided.length !== expected.length) return false;
  var diff = 0;
  for (var i = 0; i < expected.length; i++) {
    diff |= expected.charCodeAt(i) ^ provided.charCodeAt(i);
  }
  return diff === 0;
}

/** IDs are positive integers; anything else is rejected before touching the sheet. */
function parseId_(id) {
  var n = Number(id);
  if (id === null || id === undefined || id === '' || !isFinite(n) || n <= 0 || Math.floor(n) !== n) {
    throw appError_('INVALID_ID', 'ID must be a positive whole number');
  }
  return n;
}

/**
 * Maps an API record onto sheet headers, keeping only known fields. An "id"
 * key, or any unknown key, is ignored — the ID column can only be set by nextId_.
 */
function sanitiseRecord_(record) {
  if (!record || typeof record !== 'object') {
    throw appError_('BAD_REQUEST', 'record must be an object');
  }
  var out = {};
  Object.keys(FIELD_MAP).forEach(function (field) {
    if (record[field] === undefined) return;
    var value = record[field];
    if (value === null) value = '';
    if (typeof value === 'string' && value.length > 5000) {
      throw appError_('VALIDATION', field + ' is too long (max 5000 characters)');
    }
    // A leading "=" would be evaluated by Sheets as a formula.
    if (typeof value === 'string' && /^[=+\-@]/.test(value)) value = "'" + value;
    out[FIELD_MAP[field]] = value;
  });
  return out;
}

/**
 * Calendar-date fields. Sheets converts a typed "2026-09-20" into a Date at
 * midnight in the spreadsheet's timezone; toISOString() on that would give the
 * previous day in UTC for IST. These are formatted back as plain dates in the
 * script's timezone instead.
 */
var DATE_FIELDS = ['contentDate'];

function rowToRecord_(row, headers) {
  headers = headers || SHEET_HEADERS;
  var record = { id: Number(row[0]) };
  Object.keys(FIELD_MAP).forEach(function (field) {
    var index = headers.indexOf(FIELD_MAP[field]);
    var value = index < 0 ? '' : row[index];
    if (value instanceof Date) {
      value = DATE_FIELDS.indexOf(field) >= 0
        ? Utilities.formatDate(value, Session.getScriptTimeZone(), 'yyyy-MM-dd')
        : value.toISOString();
    }
    if (typeof value === 'string' && value.charAt(0) === "'" && /^'[=+\-@]/.test(value)) value = value.slice(1);
    record[field] = value === '' ? null : value;
  });
  return record;
}
