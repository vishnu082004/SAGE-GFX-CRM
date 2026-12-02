/**
 * SAGE CRM — Content Calendar web app.
 *
 * The ONLY caller is the SAGE CRM Node backend. The browser never talks to this
 * script, and never sees its URL or secret.
 *
 * Request (POST, JSON body):
 *   { "secret": "...", "action": "ping" | "list" | "get" | "create" | "update" | "delete" |
 *     "workspaceList" | "workspaceGet" | "workspaceAddRow" | "workspaceUpdateCell" |
 *     "workspaceDeleteRow" | "workspaceAddColumn" | "workspaceUpdateHeader" |
 *     "workspaceDeleteColumn" | "workspaceSave", ... }   
 *
 * Response (always HTTP 200 — Apps Script web apps cannot set status codes):
 *   { "ok": true,  "data": ... }
 *   { "ok": false, "error": { "code": "NOT_FOUND", "message": "..." } }
 *
 * The shared secret travels in the body because Apps Script does not expose
 * request headers to doPost, and a query-string secret would end up in logs.
 */

function doPost(e) {
  var request;
  try {
    request = JSON.parse((e && e.postData && e.postData.contents) || '');
  } catch (err) {
    return jsonResponse_(failure_('BAD_REQUEST', 'Request body must be valid JSON'));
  }
  return jsonResponse_(handleRequest_(request || {}));
}

/**
 * GET carries no data on purpose: a secret in a GET query string would be
 * written to Google's request logs. It only confirms the deployment is live.
 */
function doGet() {
  return jsonResponse_(success_({ service: 'sage-crm-content-calendar', method: 'Use POST' }));
}

function handleRequest_(request) {
  if (!isAuthorised_(request.secret)) {
    logRequestFailure_(request, 'UNAUTHORIZED', 'Invalid or missing secret');
    return failure_('UNAUTHORIZED', 'Invalid or missing secret');
  }

  try {
    switch (request.action) {
      case 'ping':
        return success_(diagnoseSheet_());
      case 'list':
        return success_(listContent());
      case 'get':
        return success_(getContent(request.id));
      case 'create':
        return success_(createContent(request.record, request.requestId));
      case 'update':
        return success_(updateContent(request.id, request.record));
      case 'delete':
        return success_(deleteContent(request.id));
      case 'workspaceList':
        return success_(listWorkspace_(request.department));
      case 'workspaceGet':
        return success_(listWorkspace_(request.department));
      case 'workspaceHistoricalList':
        return success_(listHistoricalWorkspace_(request.department));
      case 'workspaceSave':
        return success_(saveWorkspace_(request.workspace));
      case 'workspaceAddRow':
      case 'workspaceUpdateCell':
      case 'workspaceDeleteRow':
      case 'workspaceAddColumn':
      case 'workspaceUpdateHeader':
      case 'workspaceDeleteColumn':
        return success_(mutateWorkspaceAction_(request.action, request));
      default:
        var unknownActionMessage = 'Unknown action: ' + String(request.action);
        logRequestFailure_(request, 'BAD_REQUEST', unknownActionMessage);
        return failure_('BAD_REQUEST', unknownActionMessage);
    }
  } catch (err) {
    // Keep the Apps Script HTTP response at 200, but report the real operation
    // status in the JSON envelope. Native Sheets errors are useful here (for
    // example permissions, missing ranges, and tab failures), so preserve their
    // message after stripping credentials and control characters.
    var code = err && err.appCode ? err.appCode : 'SHEET_ERROR';
    var message = safeErrorMessage_(err);
    logRequestFailure_(request, code, message);
    return failure_(code, message);
  }
}

/** Logs diagnostic identifiers only; never log the request body or shared secret. */
function logRequestFailure_(request, code, message) {
  var action = String(request && request.action || 'unknown').slice(0, 40);
  var workspace = request && request.workspace;
  var department = String(request && request.department || workspace && workspace.department || '').slice(0, 80);
  var entry = JSON.stringify({ action: action, httpStatus: 200, appsScriptResponseStatus: 'error', department: department || null, errorCode: String(code || 'SHEET_ERROR').slice(0, 40), errorMessage: String(message || '').slice(0, 300) });
  if (typeof Logger !== 'undefined' && Logger.log) Logger.log(entry);
}

/** Safe native Apps Script detail for both the JSON response and structured log. */
function safeErrorMessage_(err) {
  var message = String(err && err.message || 'Google Sheets operation failed');
  try {
    var properties = PropertiesService.getScriptProperties();
    ['SHARED_SECRET', 'SPREADSHEET_ID'].forEach(function (key) {
      var value = properties.getProperty(key);
      if (value) message = message.split(value).join('[redacted]');
    });
  } catch (ignore) { /* Preserve the original safe error if properties cannot be read. */ }
  return message.replace(/[\r\n\u0000-\u001f]/g, ' ').slice(0, 300);
}
