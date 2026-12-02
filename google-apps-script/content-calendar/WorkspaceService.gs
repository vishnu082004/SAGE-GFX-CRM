/** Active department sheets. Historical sheets are retained and never renamed. */
var WORKSPACE_DEPARTMENTS_ = ['SEO', 'SMM', 'Web Development', 'Videography', 'Video Editing'];
var HISTORICAL_WORKSPACE_DEPARTMENTS_ = ['Graphic Design', 'Video & Reel Editing'];
var WORKSPACE_META_SHEET_ = 'Content Workspace Metadata';
var WORKSPACE_META_HEADERS_ = ['Department', 'Columns JSON', 'Version'];
var WORKSPACE_CHANNEL_OPTIONS_ = ['Instagram', 'Facebook', 'LinkedIn', 'Twitter/X', 'TikTok', 'YouTube'];
var WORKSPACE_STATUS_OPTIONS_ = ['Planned', 'Scheduled', 'In Progress', 'In Review', 'Approved', 'Published', 'On Hold'];
var WORKSPACE_POST_TYPE_OPTIONS_ = ['Educational', 'Promotional', 'Product Update/Announcement', 'Research', 'Event (Greeting)', 'Employee Testimonial', 'Behind the Scenes'];

function workspaceDefaultColumns_(department) {
  var columns = {
    'SEO': [
      ['clientName', 'Client Name', 'text'], ['targetKeyword', 'Target Keyword', 'text'], ['searchIntent', 'Search Intent', 'text'],
      ['targetUrl', 'Target URL', 'url'], ['activity', 'SEO Activity', 'text'], ['contentTopic', 'Content Topic', 'text'],
      ['keywordStatus', 'Keyword Status', 'text'], ['onPageStatus', 'On-Page SEO Status', 'text'], ['technicalStatus', 'Technical SEO Status', 'text'],
      ['backlinkStatus', 'Backlink Status', 'text'], ['assignedEmployee', 'Assigned Employee', 'text'], ['priority', 'Priority', 'dropdown', ['Low', 'Medium', 'High', 'Urgent']],
      ['startDate', 'Start Date', 'date'], ['deadline', 'Deadline', 'date'], ['reportLink', 'SEO Report Link', 'url'], ['taskStatus', 'Task Status', 'text'], ['remarks', 'Remarks', 'text'],
    ],
    'SMM': [
      ['clientName', 'Client Name', 'text'], ['platform', 'Social Platform', 'text'], ['contentType', 'Content Type', 'text'], ['topic', 'Content Topic', 'text'],
      ['caption', 'Caption', 'text'], ['creativeLink', 'Creative Link', 'url'], ['publishingDate', 'Publishing Date', 'date'], ['publishingTime', 'Publishing Time', 'time'],
      ['assignedEmployee', 'Assigned Employee', 'text'], ['approvalStatus', 'Client Approval Status', 'text'], ['clientFeedback', 'Client Feedback', 'text'], ['revisionStatus', 'Revision Status', 'text'],
      ['publishingStatus', 'Publishing Status', 'text'], ['publishedUrl', 'Published URL', 'url'], ['remarks', 'Remarks', 'text'],
    ],
    'Web Development': [
      ['clientName', 'Client Name', 'text'], ['projectName', 'Project Name', 'text'], ['websiteName', 'Website Name', 'text'], ['websitePage', 'Website Page', 'text'],
      ['module', 'Module', 'text'], ['developmentTask', 'Development Task', 'text'], ['taskDescription', 'Task Description', 'text'], ['assignedDeveloper', 'Assigned Developer', 'text'],
      ['priority', 'Priority', 'dropdown', ['Low', 'Medium', 'High', 'Urgent']], ['startDate', 'Start Date', 'date'], ['deadline', 'Deadline', 'date'], ['gitLink', 'Git Repository Link', 'url'],
      ['previewUrl', 'Preview URL', 'url'], ['testingStatus', 'Testing Status', 'text'], ['clientCorrection', 'Client Correction', 'text'], ['deliveryStatus', 'Delivery Status', 'text'], ['remarks', 'Remarks', 'text'],
    ],
    'Videography': [
      ['clientName', 'Client Name', 'text'], ['shootTitle', 'Shoot Title', 'text'], ['shootType', 'Shoot Type', 'text'], ['location', 'Shoot Location', 'text'],
      ['shootDate', 'Shoot Date', 'date'], ['shootTime', 'Shoot Time', 'time'], ['requirements', 'Shoot Requirements', 'text'], ['videographer', 'Assigned Videographer', 'text'],
      ['equipmentNotes', 'Camera or Equipment Notes', 'text'], ['rawFootageLink', 'Raw Footage Link', 'url'], ['shootStatus', 'Shoot Status', 'text'], ['deliveryToEditor', 'Delivery to Editor', 'text'], ['remarks', 'Remarks', 'text'],
    ],
    'Video Editing': [
      ['clientName', 'Client Name', 'text'], ['videoTitle', 'Video Title', 'text'], ['videoType', 'Video Type', 'text'], ['platform', 'Platform', 'text'],
      ['assignedEditor', 'Assigned Editor', 'text'], ['rawFootageLink', 'Raw Footage Link', 'url'], ['editingStartDate', 'Editing Start Date', 'date'], ['deadline', 'Deadline', 'date'],
      ['draftVideoLink', 'Draft Video Link', 'url'], ['clientFeedback', 'Client Feedback', 'text'], ['revisionNumber', 'Revision Number', 'number'], ['editingStatus', 'Editing Status', 'text'],
      ['finalVideoLink', 'Final Video Link', 'url'], ['deliveryStatus', 'Delivery Status', 'text'], ['remarks', 'Remarks', 'text'],
    ],
  };
  var active = columns[department];
  if (active) return active.map(function (column) {
    var result = { id: column[0], name: column[1], type: column[2] };
    if (column[3]) result.options = column[3];
    return result;
  });
  return [
    { id: 'channel', name: 'Channel', type: 'dropdown', options: WORKSPACE_CHANNEL_OPTIONS_ },
    { id: 'day', name: 'Day', type: 'text', readOnly: true },
    { id: 'status', name: 'Status', type: 'dropdown', options: WORKSPACE_STATUS_OPTIONS_ },
    { id: 'date', name: 'Date', type: 'date' },
    { id: 'time', name: 'Time', type: 'time' },
    { id: 'postType', name: 'Post Topic/Type', type: 'dropdown', options: WORKSPACE_POST_TYPE_OPTIONS_ },
    { id: 'copy', name: 'Copy', type: 'text' },
    { id: 'visualDriveLink', name: 'Visual Drive Link', type: 'url' },
    { id: 'assetLink', name: 'Link to Assets', type: 'url' },
  ];
}

function workspaceHeaders_(columns) {
  return ['ID'].concat(columns.map(function (column) { return column.name; }));
}

function listWorkspace_(department) {
  var normalized = normalizeWorkspaceDepartment_(department);
  return withLock_(function () {
    return readWorkspace_(normalized, ensureWorkspace_(normalized));
  });
}

/** Read-only view of historical department tabs. It never creates or changes a sheet. */
function listHistoricalWorkspace_(department) {
  var value = String(department || '').trim();
  if (HISTORICAL_WORKSPACE_DEPARTMENTS_.indexOf(value) < 0) throw appError_('INVALID_DEPARTMENT', 'Choose an existing historical department tab');
  var sheet = getSpreadsheet_().getSheetByName(value);
  if (!sheet) return { department: value, historical: true, readOnly: true, exists: false, headers: [], rows: [] };
  var lastRow = sheet.getLastRow();
  var lastColumn = sheet.getLastColumn();
  if (!lastRow || !lastColumn) return { department: value, historical: true, readOnly: true, exists: true, headers: [], rows: [] };
  var values = sheet.getRange(1, 1, Math.min(lastRow, 5001), lastColumn).getValues();
  var display = values.map(function (row) {
    return row.map(function (cell) {
      if (cell instanceof Date) return Utilities.formatDate(cell, Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss');
      return cell === null || cell === undefined ? '' : String(cell);
    });
  });
  return { department: value, historical: true, readOnly: true, exists: true,
    headers: display[0] || [], rows: display.slice(1), truncated: lastRow > 5001 };
}

function saveWorkspace_(workspace) {
  if (!workspace || typeof workspace !== 'object') throw appError_('VALIDATION', 'Workspace data is required');
  var department = normalizeWorkspaceDepartment_(workspace.department);
  var columns = validateWorkspaceColumns_(workspace.columns);
  var rows = validateWorkspaceRows_(workspace.rows, columns);
  var expectedVersion = parseWorkspaceVersion_(workspace.expectedVersion === undefined ? workspace.version : workspace.expectedVersion);
  return mutateWorkspace_(department, expectedVersion, function () { return { columns: columns, rows: rows }; });
}

/** Individual operations are supported for clients that save edits immediately. */
function mutateWorkspaceAction_(action, request) {
  request = request || {};
  var department = normalizeWorkspaceDepartment_(request.department);
  var expectedVersion = parseWorkspaceVersion_(request.expectedVersion);
  return mutateWorkspace_(department, expectedVersion, function (workspace) {
    var columns = workspace.columns;
    var rows = workspace.rows;
    if (action === 'workspaceAddRow') {
      var row = request.row;
      if (!row || typeof row !== 'object') throw appError_('INVALID_ROW', 'A row object is required');
      rows.push({ id: String(row.id || Utilities.getUuid()), cells: row.cells || {} });
    } else if (action === 'workspaceUpdateCell') {
      var target = rows.find(function (entry) { return entry.id === String(request.rowId || ''); });
      if (!target) throw appError_('NOT_FOUND', 'Workspace row was not found');
      var column = columns.find(function (entry) { return entry.id === String(request.columnId || ''); });
      if (!column) throw appError_('INVALID_COLUMN', 'Workspace column was not found');
      if (column.readOnly) throw appError_('VALIDATION', 'This workspace cell is read-only');
      target.cells[column.id] = request.value === null || request.value === undefined ? '' : request.value;
      if (column.id === 'date' && columns.some(function (entry) { return entry.id === 'day'; })) target.cells.day = dayForDate_(target.cells.date);
    } else if (action === 'workspaceDeleteRow') {
      var beforeRows = rows.length;
      rows = rows.filter(function (entry) { return entry.id !== String(request.rowId || ''); });
      if (rows.length === beforeRows) throw appError_('NOT_FOUND', 'Workspace row was not found');
    } else if (action === 'workspaceAddColumn') {
      var newColumn = request.column;
      columns = validateWorkspaceColumns_(columns.concat([newColumn]));
      rows = rows.map(function (entry) { var cells = Object.assign({}, entry.cells); cells[newColumn.id] = ''; return { id: entry.id, cells: cells }; });
    } else if (action === 'workspaceUpdateHeader') {
      var found = false;
      columns = columns.map(function (entry) {
        if (entry.id !== String(request.columnId || '')) return entry;
        found = true;
        return Object.assign({}, entry, { name: request.name });
      });
      if (!found) throw appError_('INVALID_COLUMN', 'Workspace column was not found');
      columns = validateWorkspaceColumns_(columns);
    } else if (action === 'workspaceDeleteColumn') {
      var oldCount = columns.length;
      columns = columns.filter(function (entry) { return entry.id !== String(request.columnId || ''); });
      if (columns.length === oldCount) throw appError_('INVALID_COLUMN', 'Workspace column was not found');
      if (!columns.length) throw appError_('INVALID_COLUMN', 'A workspace must keep at least one column');
      rows = rows.map(function (entry) { var cells = Object.assign({}, entry.cells); delete cells[String(request.columnId)]; return { id: entry.id, cells: cells }; });
    } else {
      throw appError_('BAD_REQUEST', 'Unknown workspace action: ' + action);
    }
    return { columns: columns, rows: rows };
  });
}

function mutateWorkspace_(department, expectedVersion, change) {
  return withLock_(function () {
    var state = ensureWorkspace_(department);
    if (state.version !== expectedVersion) throw appError_('CONFLICT', 'This workspace changed elsewhere. Refresh before saving.');
    var current = readWorkspace_(department, state);
    var changed = change(current);
    var columns = validateWorkspaceColumns_(changed.columns);
    var rows = validateWorkspaceRows_(changed.rows, columns);
    writeWorkspaceRows_(state.sheet, columns, rows);
    var nextVersion = state.version + 1;
    state.meta.getRange(state.metaRow, 2, 1, 2).setValues([[JSON.stringify(columns), nextVersion]]);
    return readWorkspace_(department, { meta: state.meta, metaRow: state.metaRow, sheet: state.sheet, columns: columns, version: nextVersion });
  });
}

/**
 * Creates only missing department tabs. Existing tabs are adopted only when
 * their headers exactly match the supported schema; no migration or rewrite.
 */
function ensureWorkspace_(department) {
  var spreadsheet = getSpreadsheet_();
  var tabName = workspaceTabName_(department);
  var sheet = spreadsheet.getSheetByName(tabName);
  var meta = spreadsheet.getSheetByName(WORKSPACE_META_SHEET_);
  var columns = null;
  var version = 1;
  var metaRow = -1;
  var metaRows = [];

  if (meta) {
    if (meta.getLastRow() < 1) throw appError_('WORKSPACE_INVALID', 'Workspace metadata tab is empty; existing data was left untouched');
    var actualMetaHeaders = meta.getRange(1, 1, 1, WORKSPACE_META_HEADERS_.length).getValues()[0].map(String);
    if (!sameHeaders_(actualMetaHeaders, WORKSPACE_META_HEADERS_)) throw appError_('WORKSPACE_INVALID', 'Workspace metadata headers are invalid; existing data was left untouched');
    metaRows = meta.getLastRow() > 1 ? meta.getRange(2, 1, meta.getLastRow() - 1, WORKSPACE_META_HEADERS_.length).getValues() : [];
    for (var i = 0; i < metaRows.length; i++) if (String(metaRows[i][0]) === department) { metaRow = i + 2; break; }
  }

  if (!sheet) {
    if (metaRow > 0) throw appError_('WORKSPACE_INVALID', 'Department tab is missing; refusing to recreate it because saved data may exist');
    sheet = spreadsheet.insertSheet(tabName);
    columns = workspaceDefaultColumns_(department);
    sheet.getRange(1, 1, 1, columns.length + 1).setValues([workspaceHeaders_(columns)]);
  } else if (metaRow > 0) {
    try { columns = validateWorkspaceColumns_(JSON.parse(metaRows[metaRow - 2][1])); }
    catch (err) { throw appError_('WORKSPACE_INVALID', 'Workspace column metadata is invalid; existing data was left untouched'); }
    version = Number(metaRows[metaRow - 2][2]);
    if (!Number.isInteger(version) || version < 1) throw appError_('WORKSPACE_INVALID', 'Workspace version metadata is invalid');
    validateWorkspaceSheetHeaders_(sheet, columns);
  } else {
    columns = workspaceDefaultColumns_(department);
    if (sheet.getLastRow() === 0) {
      sheet.getRange(1, 1, 1, columns.length + 1).setValues([workspaceHeaders_(columns)]);
    } else {
      validateWorkspaceSheetHeaders_(sheet, columns);
    }
  }

  if (!meta) {
    meta = spreadsheet.insertSheet(WORKSPACE_META_SHEET_);
    meta.getRange(1, 1, 1, WORKSPACE_META_HEADERS_.length).setValues([WORKSPACE_META_HEADERS_]);
  }
  if (metaRow < 0) {
    meta.appendRow([department, JSON.stringify(columns), version]);
    metaRow = meta.getLastRow();
  }
  return { meta: meta, metaRow: metaRow, sheet: sheet, columns: columns, version: version };
}

function validateWorkspaceSheetHeaders_(sheet, columns) {
  if (sheet.getLastRow() < 1) throw appError_('WORKSPACE_INVALID', 'Department header row is missing; existing data was left untouched');
  var width = sheet.getLastColumn();
  var actual = sheet.getRange(1, 1, 1, width).getValues()[0].map(function (value) { return String(value).trim(); });
  if (!sameHeaders_(actual, workspaceHeaders_(columns))) throw appError_('WORKSPACE_INVALID', 'Department headers do not match the supported schema; existing data was left untouched');
}

/** Update, append, or remove only the row IDs changed by this save. */
function writeWorkspaceRows_(sheet, columns, rows) {
  var headers = workspaceHeaders_(columns);
  var currentLast = sheet.getLastRow();
  var existing = currentLast > 1 ? sheet.getRange(2, 1, currentLast - 1, headers.length).getValues() : [];
  var existingById = {};
  existing.forEach(function (row, index) { if (row[0] !== '' && row[0] !== null) existingById[String(row[0])] = index + 2; });
  var retained = {};
  var newRows = [];
  rows.forEach(function (row) {
    var id = row.id ? String(row.id) : Utilities.getUuid();
    if (retained[id]) throw appError_('INVALID_ROW', 'Row IDs must be unique');
    retained[id] = true;
    var values = [id].concat(columns.map(function (column) {
      var value = column.id === 'day' ? dayForDate_(row.cells.date) : row.cells[column.id];
      if (value === undefined || value === null) return '';
      if (typeof value === 'string' && /^[=+\-@]/.test(value)) return "'" + value;
      return value;
    }));
    var rowNumber = existingById[id];
    if (rowNumber) sheet.getRange(rowNumber, 1, 1, headers.length).setValues([values]);
    else newRows.push(values);
  });
  var rowsToDelete = Object.keys(existingById).filter(function (id) { return !retained[id]; }).map(function (id) { return existingById[id]; }).sort(function (a, b) { return b - a; });
  rowsToDelete.forEach(function (rowNumber) { sheet.deleteRow(rowNumber); });
  newRows.forEach(function (values) { sheet.appendRow(values); });
  var currentWidth = sheet.getLastColumn();
  if (currentWidth > headers.length) sheet.deleteColumns(headers.length + 1, currentWidth - headers.length);
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
}

function readWorkspace_(department, state) {
  var lastRow = state.sheet.getLastRow();
  var width = state.columns.length + 1;
  var dateIndex = state.columns.findIndex(function (column) { return column.id === 'date'; });
  var rows = lastRow < 2 ? [] : state.sheet.getRange(2, 1, lastRow - 1, width).getValues().filter(function (row) { return row[0] !== '' && row[0] !== null; }).map(function (row) {
    var cells = {};
    state.columns.forEach(function (column, index) {
      var value = column.id === 'day' ? dayForDate_(dateIndex < 0 ? '' : row[dateIndex + 1]) : row[index + 1];
      if (value instanceof Date) value = column.type === 'date' ? Utilities.formatDate(value, Session.getScriptTimeZone(), 'yyyy-MM-dd') : value.toISOString();
      if (typeof value === 'string' && /^'[=+\-@]/.test(value)) value = value.slice(1);
      cells[column.id] = value === null || value === undefined ? '' : value;
    });
    return { id: String(row[0]), cells: cells };
  });
  return { department: department, version: state.version, columns: state.columns, rows: rows };
}

function normalizeWorkspaceDepartment_(department) {
  var value = String(department || '').trim().toLowerCase();
  for (var i = 0; i < WORKSPACE_DEPARTMENTS_.length; i++) if (WORKSPACE_DEPARTMENTS_[i].toLowerCase() === value) return WORKSPACE_DEPARTMENTS_[i];
  throw appError_('INVALID_DEPARTMENT', 'Department must be SEO, SMM, Web Development, Videography, or Video Editing. Historical tabs were left untouched.');
}

function parseWorkspaceVersion_(value) {
  var version = Number(value);
  if (!Number.isInteger(version) || version < 1) throw appError_('VALIDATION', 'Workspace version is invalid');
  return version;
}

function workspaceTabName_(department) { return department; }

function dayForDate_(value) {
  var key = value instanceof Date ? Utilities.formatDate(value, Session.getScriptTimeZone(), 'yyyy-MM-dd') : String(value || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return '';
  var date = new Date(key + 'T00:00:00Z');
  if (!isFinite(date.getTime())) return '';
  return ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][date.getUTCDay()];
}

function sameHeaders_(actual, expected) {
  if (actual.length !== expected.length) return false;
  for (var i = 0; i < expected.length; i++) if (actual[i] !== expected[i]) return false;
  return true;
}

function validateWorkspaceColumns_(columns) {
  if (!Array.isArray(columns) || columns.length < 1 || columns.length > 99) throw appError_('INVALID_COLUMN', 'A workspace must contain between 1 and 99 columns');
  var ids = {}, names = {};
  return columns.map(function (column) {
    if (!column || typeof column !== 'object' || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(String(column.id || ''))) throw appError_('INVALID_COLUMN', 'Column IDs must be stable identifiers');
    var name = String(column.name || '').trim();
    if (!name || name.length > 100 || name.toLowerCase() === 'id') throw appError_('INVALID_COLUMN', 'Column names must be 1 to 100 characters and cannot be ID');
    var key = name.toLowerCase();
    if (ids[column.id] || names[key]) throw appError_('INVALID_COLUMN', 'Column IDs and names must be unique');
    ids[column.id] = true; names[key] = true;
    var type = String(column.type || 'text');
    if (['text', 'number', 'date', 'time', 'dropdown', 'url'].indexOf(type) < 0) throw appError_('VALIDATION', 'Unsupported column type');
    var options = Array.isArray(column.options) ? column.options.map(function (item) { return String(item).trim(); }).filter(Boolean) : [];
    if (type === 'dropdown' && (!options.length || options.length > 100)) throw appError_('VALIDATION', 'Dropdown columns need between 1 and 100 choices');
    return { id: String(column.id), name: name, type: type, options: type === 'dropdown' ? options : undefined, readOnly: column.readOnly === true };
  });
}

function validateWorkspaceRows_(rows, columns) {
  if (!Array.isArray(rows) || rows.length > 5000) throw appError_('VALIDATION', 'A workspace can contain at most 5000 rows');
  var allowed = {};
  columns.forEach(function (column) { allowed[column.id] = column; });
  var seen = {};
  return rows.map(function (row) {
    if (!row || typeof row !== 'object' || (row.id && !/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(String(row.id)))) throw appError_('INVALID_ROW', 'Row IDs must be stable identifiers');
    if (row.id && seen[row.id]) throw appError_('INVALID_ROW', 'Row IDs must be unique');
    if (row.id) seen[row.id] = true;
    var source = row.cells && typeof row.cells === 'object' ? row.cells : {};
    var cells = {};
    Object.keys(source).forEach(function (id) {
      if (!allowed[id]) throw appError_('INVALID_COLUMN', 'Cell refers to a missing column');
      var column = allowed[id];
      var value = source[id];
      if (value === null || value === undefined || value === '') { cells[id] = ''; return; }
      if (column.type === 'number') {
        if (!isFinite(Number(value))) throw appError_('VALIDATION', 'A number column contains an invalid value');
        cells[id] = Number(value); return;
      }
      value = String(value);
      if (value.length > 5000) throw appError_('VALIDATION', 'Cell values cannot exceed 5000 characters');
      if (column.type === 'date') {
        var date = new Date(value + 'T00:00:00Z');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw appError_('VALIDATION', 'Date cells must use a real YYYY-MM-DD date');
      }
      if (column.type === 'time' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) throw appError_('VALIDATION', 'Time cells must use 24-hour HH:MM format');
      if (column.type === 'dropdown' && column.options.indexOf(value) < 0) throw appError_('VALIDATION', 'A cell value is not one of its dropdown choices');
      if (column.type === 'url' && value && !/^https?:\/\//i.test(value)) throw appError_('VALIDATION', 'URL cells must use http or https');
      cells[id] = value;
    });
    return { id: row.id ? String(row.id) : '', cells: cells };
  });
}
