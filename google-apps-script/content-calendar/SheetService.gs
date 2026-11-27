/**
 * Sheet access for the Content Calendar.
 *
 * Column A is always "ID": a sequential, never-reused integer generated here.
 * Nothing outside this script may set or change it.
 */

var SHEET_NAME = 'Content Calendar';

/** Column order in the sheet. "ID" MUST stay first. */
var SHEET_HEADERS = [
  'ID',
  'Content Date',
  'Client',
  'Platform',
  'Topic',
];

/** API field name <-> sheet header. Only these fields are accepted from callers. */
var FIELD_MAP = {
  contentDate: 'Content Date',
  client: 'Client',
  platform: 'Platform',
  topic: 'Topic',
};

var LOCK_WAIT_MS = 10000;
var LAST_ID_PROPERTY = 'CONTENT_LAST_ID';
var CREATE_REQUEST_PROPERTY_PREFIX = 'CONTENT_CREATE_REQUEST_';
var CREATE_REQUEST_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

// ---------------------------------------------------------------------------
// Public operations
// ---------------------------------------------------------------------------

function listContent() {
  var sheet = getSheet_();
  return readRows_(sheet);
}

function getContent(id) {
  var sheet = getSheet_();
  var headers = getSheetHeaders_(sheet);
  var rowNumber = findRowNumber_(sheet, parseId_(id));
  return rowToRecord_(sheet.getRange(rowNumber, 1, 1, headers.length).getValues()[0], headers);
}

function createContent(record, requestId) {
  var values = sanitiseRecord_(record);
  var requestKey = String(requestId || '').trim();
  if (requestKey && !/^[a-z0-9-]{16,80}$/i.test(requestKey)) {
    throw appError_('BAD_REQUEST', 'requestId is invalid');
  }
  return withLock_(function () {
    var sheet = getSheet_();
    var headers = getSheetHeaders_(sheet);
    var properties = PropertiesService.getScriptProperties();
    var requestProperty = requestKey ? CREATE_REQUEST_PROPERTY_PREFIX + requestKey : null;
    if (requestProperty) {
      var now = Date.now();
      pruneCreateRequestProperties_(properties, now);
      var priorValue = properties.getProperty(requestProperty);
      if (priorValue) {
        var priorParts = priorValue.split('|');
        var priorId = priorParts[0];
        var createdAt = Number(priorParts[1]);
        if (!createdAt || now - createdAt > CREATE_REQUEST_RETENTION_MS) {
          properties.deleteProperty(requestProperty);
          priorId = null;
        }
      }
      if (priorId) {
        try {
          var priorRow = findRowNumber_(sheet, parseId_(priorId));
          return rowToRecord_(sheet.getRange(priorRow, 1, 1, headers.length).getValues()[0], headers);
        } catch (err) {
          if (!err || err.appCode !== 'NOT_FOUND') throw err;
          properties.deleteProperty(requestProperty);
        }
      }
    }
    var id = nextId_(sheet);
    if (requestProperty) properties.setProperty(requestProperty, String(id) + '|' + String(Date.now()));

    var row = headers.map(function (header) {
      if (header === 'ID') return id;
      return values[header] === undefined ? '' : values[header];
    });
    try {
      sheet.appendRow(row);
    } catch (err) {
      if (requestProperty) properties.deleteProperty(requestProperty);
      throw err;
    }
    return rowToRecord_(row, headers);
  });
}

function pruneCreateRequestProperties_(properties, now) {
  var all = properties.getProperties();
  Object.keys(all).forEach(function (key) {
    if (key.indexOf(CREATE_REQUEST_PROPERTY_PREFIX) !== 0) return;
    var parts = String(all[key]).split('|');
    var createdAt = Number(parts[1]);
    if (!createdAt || now - createdAt > CREATE_REQUEST_RETENTION_MS) properties.deleteProperty(key);
  });
}

function updateContent(id, record) {
  var numericId = parseId_(id);
  var values = sanitiseRecord_(record);

  return withLock_(function () {
    var sheet = getSheet_();
    var headers = getSheetHeaders_(sheet);
    var rowNumber = findRowNumber_(sheet, numericId);
    var range = sheet.getRange(rowNumber, 1, 1, headers.length);
    var row = range.getValues()[0];

    headers.forEach(function (header, index) {
      // ID is never writable through the API.
      if (header === 'ID') return;
      if (values[header] !== undefined) row[index] = values[header];
    });
    range.setValues([row]);
    return rowToRecord_(row, headers);
  });
}

function deleteContent(id) {
  var numericId = parseId_(id);
  return withLock_(function () {
    var sheet = getSheet_();
    var rowNumber = findRowNumber_(sheet, numericId);
    sheet.deleteRow(rowNumber);
    return { id: numericId, deleted: true };
  });
}

// ---------------------------------------------------------------------------
// Sheet structure
// ---------------------------------------------------------------------------

/**
 * Returns the existing calendar sheet after checking all headers. It never
 * creates tabs or rewrites headers, so an unexpected sheet needs manual review.
 */

function getSheet_() {
  var spreadsheet = getSpreadsheet_();
  var sheet = spreadsheet.getSheetByName(SHEET_NAME);

  if (!sheet) {
    throw appError_('SHEET_NOT_FOUND', 'The "' + SHEET_NAME + '" tab was not found');
  }

  if (sheet.getLastRow() === 0) throw appError_('SHEET_INVALID', 'The expected header row is missing');

  getSheetHeaders_(sheet);
  return sheet;
}

/** Accepts only the fixed five-column calendar contract. */
function getSheetHeaders_(sheet) {
  var width = sheet.getLastColumn();
  var actualHeaders = sheet.getRange(1, 1, 1, width).getValues()[0].map(function (header) {
    return String(header).trim();
  });
  var expected = width === SHEET_HEADERS.length ? SHEET_HEADERS : null;
  if (!expected) throw appError_('SHEET_INVALID', 'The Content Calendar must use the fixed five-column schema');
  for (var i = 0; i < expected.length; i++) {
    if (actualHeaders[i] !== expected[i]) {
      throw appError_(
        'SHEET_INVALID',
        'Header mismatch at column ' + (i + 1) +
        '. Expected "' + expected[i] +
        '" but found "' + actualHeaders[i] + '"'
      );
    }
  }
  return actualHeaders;
}

/**
 * Always opens the explicitly configured spreadsheet. This prevents a bound
 * script from silently pointing at a different active spreadsheet.
 */
function getSpreadsheet_() {
  var id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (!id) throw appError_('SPREADSHEET_NOT_FOUND', 'The SPREADSHEET_ID script property is missing');
  var spreadsheet;
  try {
    spreadsheet = SpreadsheetApp.openById(id);
  } catch (err) {
    throw appError_('SPREADSHEET_NOT_FOUND', 'The configured spreadsheet could not be opened: ' + safeErrorMessage_(err));
  }
  if (!spreadsheet) throw appError_('SHEET_INVALID', 'No spreadsheet is configured for this script');
  return spreadsheet;
}

/** Non-mutating health check: never creates a tab or changes existing headers. */
function diagnoseSheet_() {
  var spreadsheet = getSpreadsheet_();
  var sheet = spreadsheet.getSheetByName(SHEET_NAME);
  if (!sheet) throw appError_('SHEET_NOT_FOUND', 'The "' + SHEET_NAME + '" tab was not found');
  if (sheet.getLastRow() === 0) {
    throw appError_('SHEET_INVALID', 'The expected header row is missing');
  }
  var actual = getSheetHeaders_(sheet);
  return { pong: true, sheet: SHEET_NAME, headers: actual };
}

function readRows_(sheet) {
  var headers = getSheetHeaders_(sheet);
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  var values = sheet.getRange(2, 1, lastRow - 1, headers.length).getValues();
  return values
    .filter(function (row) { return row[0] !== '' && row[0] !== null; })
    .map(function (row) { return rowToRecord_(row, headers); });
}

function findRowNumber_(sheet, id) {
  var lastRow = sheet.getLastRow();
  if (lastRow >= 2) {
    var ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (var i = 0; i < ids.length; i++) {
      if (Number(ids[i][0]) === id) return i + 2;
    }
  }
  throw appError_('NOT_FOUND', 'Content ' + id + ' was not found');
}

// ---------------------------------------------------------------------------
// ID generation
// ---------------------------------------------------------------------------

/**
 * Next sequential ID. The high-water mark is kept in a script property as well
 * as derived from the sheet, so deleting the newest row never lets its ID be
 * handed out again. Must be called inside the script lock.
 */
function nextId_(sheet) {
  var properties = PropertiesService.getScriptProperties();
  var stored = Number(properties.getProperty(LAST_ID_PROPERTY)) || 0;

  var maxInSheet = 0;
  var lastRow = sheet.getLastRow();
  if (lastRow >= 2) {
    sheet.getRange(2, 1, lastRow - 1, 1).getValues().forEach(function (r) {
      var n = Number(r[0]);
      if (n > maxInSheet) maxInSheet = n;
    });
  }

  var next = Math.max(stored, maxInSheet) + 1;
  properties.setProperty(LAST_ID_PROPERTY, String(next));
  return next;
}

/** Serialises writes so two concurrent creates can never receive the same ID. */
function withLock_(fn) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(LOCK_WAIT_MS);
  } catch (err) {
    throw appError_('BUSY', 'The content calendar is busy, please retry');
  }
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}
