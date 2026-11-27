/**
 * Google Apps Script emulator for tests.
 *
 * Loads the REAL files from google-apps-script/content-calendar/*.gs into a Node
 * vm sandbox and provides just enough of the Apps Script runtime for them:
 * SpreadsheetApp (in-memory), LockService, PropertiesService, ContentService,
 * Utilities.formatDate and Session. The script logic under test — auto-ID,
 * header creation, validation, error codes — is therefore the code that gets
 * deployed, not a re-implementation of it.
 *
 * It also reproduces behaviour of the real web app that matters to the client:
 *   - every POST answers 302 to a googleusercontent "echo" URL, and the JSON is
 *     served from that redirect target
 *   - responses are HTTP 200 even for application errors
 *   - Sheets turns a typed "YYYY-MM-DD" into a Date at midnight in the
 *     spreadsheet timezone
 *
 * Failure modes (setMode) simulate what a live deployment can do to the backend:
 *   'http500'   Google returns a 500 HTML error page
 *   'html'      200 with an HTML page (e.g. an authorisation / sign-in page)
 *   'badjson'   200 with a non-JSON body
 *   'timeout'   never responds
 *   'sheet'     the spreadsheet itself throws (quota, permissions)
 *   'busy'      the script lock cannot be acquired
 */
const fs = require('fs');
const http = require('http');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const SCRIPT_DIR = path.resolve(__dirname, '../../../google-apps-script/content-calendar');
const TIMEZONE = 'Asia/Kolkata';

/**
 * IDs the emulator issues start above ID_BASE (900,000,000). The test backends
 * share the developer's database, which now also holds mirrors of the REAL
 * content sheet (IDs 1, 2, 3, …); emulated IDs in a separate range can never
 * collide with them.
 */
const ID_BASE = 900000000;

function createEmulator({ secret = 'test-secret-0123456789abcdef-0123456789', port = 0, idBase = ID_BASE } = {}) {
  let mode = 'normal';
  let spreadsheet;
  let properties;
  let ctx;
  let ScriptDate;
  const pending = new Map();
  const hangingResponses = new Set();

  // --- in-memory Sheets ------------------------------------------------------

  /** Simulates Sheets' automatic parsing of a typed date into a Date value. */
  function toCellValue(v) {
    if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) {
      const [y, m, d] = v.split('-').map(Number);
      // Midnight in IST expressed as a UTC instant (IST = UTC+05:30).
      return new ScriptDate(Date.UTC(y, m - 1, d) - 330 * 60000);
    }
    return v;
  }

  function guard() {
    if (mode === 'sheet') throw new Error('Service Spreadsheets failed while accessing document');
  }

  class Range {
    constructor(sheet, row, col, numRows, numCols) {
      Object.assign(this, { sheet, row, col, numRows, numCols });
    }
    getValues() {
      guard();
      const out = [];
      for (let r = 0; r < this.numRows; r += 1) {
        const src = this.sheet.rows[this.row - 1 + r] || [];
        const line = [];
        for (let c = 0; c < this.numCols; c += 1) {
          const v = src[this.col - 1 + c];
          line.push(v === undefined ? '' : v);
        }
        out.push(line);
      }
      return out;
    }
    setValues(values) {
      guard();
      values.forEach((line, r) => {
        const idx = this.row - 1 + r;
        while (this.sheet.rows.length <= idx) this.sheet.rows.push([]);
        line.forEach((v, c) => {
          this.sheet.rows[idx][this.col - 1 + c] = toCellValue(v);
        });
      });
      return this;
    }
  }

  class Sheet {
    constructor(name) {
      this.name = name;
      this.rows = [];
    }
    getLastRow() {
      guard();
      let last = 0;
      this.rows.forEach((r, i) => {
        if (r.some((v) => v !== '' && v !== undefined && v !== null)) last = i + 1;
      });
      return last;
    }
    getRange(row, col, numRows = 1, numCols = 1) {
      return new Range(this, row, col, numRows, numCols);
    }
    appendRow(values) {
      guard();
      this.rows.length = this.getLastRow();
      this.rows.push(values.map(toCellValue));
      return this;
    }
    deleteRow(n) {
      guard();
      this.rows.splice(n - 1, 1);
      return this;
    }
    deleteRows(start, count) {
      guard();
      this.rows.splice(start - 1, count);
      return this;
    }
    deleteColumns(start, count) {
      guard();
      this.rows.forEach((row) => row.splice(start - 1, count));
      return this;
    }
    getLastColumn() {
      guard();
      return this.rows.reduce((max, row) => {
        for (let i = row.length - 1; i >= 0; i -= 1) {
          if (row[i] !== '' && row[i] !== undefined && row[i] !== null) return Math.max(max, i + 1);
        }
        return max;
      }, 0);
    }
  }

  function freshSpreadsheet() {
    const sheets = new Map();
    return {
      sheets,
      getSheetByName: (name) => {
        guard();
        return sheets.get(name) || null;
      },
      insertSheet: (name) => {
        guard();
        const s = new Sheet(name);
        sheets.set(name, s);
        return s;
      },
    };
  }

  // --- Apps Script runtime ---------------------------------------------------

  function load() {
    spreadsheet = freshSpreadsheet();
    properties = new Map([['SHARED_SECRET', secret], ['SPREADSHEET_ID', 'test-spreadsheet-id'], ['CONTENT_LAST_ID', String(idBase)]]);

    const sandbox = {
      SpreadsheetApp: {
        getActiveSpreadsheet: () => spreadsheet,
        openById: () => spreadsheet,
      },
      PropertiesService: {
        getScriptProperties: () => ({
          getProperty: (k) => (properties.has(k) ? properties.get(k) : null),
          setProperty: (k, v) => {
            properties.set(k, String(v));
          },
          getProperties: () => Object.fromEntries(properties.entries()),
          deleteProperty: (k) => properties.delete(k),
        }),
      },
      LockService: {
        getScriptLock: () => ({
          waitLock: () => {
            if (mode === 'busy') throw new Error('Lock timeout');
          },
          releaseLock: () => {},
        }),
      },
      ContentService: {
        MimeType: { JSON: 'application/json' },
        createTextOutput: (content) => ({ content, setMimeType() { return this; } }),
      },
      Utilities: {
        getUuid: () => crypto.randomUUID(),
        formatDate: (date, tz, pattern) => {
          if (pattern === 'yyyy-MM') return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit' }).format(date);
          if (pattern === 'yyyy-MM-dd') return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
          throw new Error(`Emulator: unsupported pattern ${pattern}`);
        },
      },
      Session: { getScriptTimeZone: () => TIMEZONE },
      console,
    };

    ctx = vm.createContext(sandbox);
    ScriptDate = vm.runInContext('Date', ctx);
    for (const file of ['Utils.gs', 'SheetService.gs', 'WorkspaceService.gs', 'Code.gs']) {
      vm.runInContext(fs.readFileSync(path.join(SCRIPT_DIR, file), 'utf8'), ctx, { filename: file });
    }
  }

  function execute(body) {
    const output = ctx.doPost({ postData: { contents: body } });
    return output.content;
  }

  // --- HTTP ------------------------------------------------------------------

  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');

    if (req.method === 'GET' && url.pathname === '/echo') {
      const token = url.searchParams.get('t');
      const content = pending.get(token);
      pending.delete(token);
      if (content === undefined) {
        res.writeHead(404, { 'Content-Type': 'text/html' });
        return res.end('<html>Not found</html>');
      }
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      return res.end(content);
    }

    if (req.method !== 'POST' || url.pathname !== '/exec') {
      res.writeHead(404);
      return res.end();
    }

    let body = '';
    req.on('data', (c) => {
      body += c;
    });
    req.on('end', () => {
      if (mode === 'timeout') {
        hangingResponses.add(res);
        return undefined;
      }
      if (mode === 'http500') {
        res.writeHead(500, { 'Content-Type': 'text/html' });
        return res.end('<html><body>Google Apps Script: Internal error</body></html>');
      }
      if (mode === 'html') {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        return res.end('<!DOCTYPE html><html><head><title>Sign in - Google Accounts</title></head></html>');
      }
      if (mode === 'badjson') {
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        return res.end('this is not json');
      }

      const token = crypto.randomBytes(8).toString('hex');
      pending.set(token, execute(body));
      res.writeHead(302, { Location: `/echo?t=${token}` });
      return res.end();
    });
    return undefined;
  });

  load();

  return {
    start: () =>
      new Promise((resolve) => {
        server.listen(port, '127.0.0.1', () => resolve(`http://127.0.0.1:${server.address().port}/exec`));
      }),
    stop: () =>
      new Promise((resolve) => {
        hangingResponses.forEach((r) => r.destroy());
        server.close(() => resolve());
      }),
    setMode: (m) => {
      mode = m;
      if (m === 'normal') {
        hangingResponses.forEach((r) => r.destroy());
        hangingResponses.clear();
      }
    },
    /** Wipes the spreadsheet AND script properties (a brand-new deployment). */
    reset: () => load(),
    /** Direct call into the script, bypassing HTTP. */
    call: (payload) => JSON.parse(execute(JSON.stringify(payload))),
    sheet: () => spreadsheet.sheets.get('Content Calendar') || null,
    sheetByName: (name) => spreadsheet.sheets.get(name) || null,
    addRawSheet: (name, rows) => {
      const s = new Sheet(name);
      s.rows = rows;
      spreadsheet.sheets.set(name, s);
      return s;
    },
    property: (k) => (properties.has(k) ? properties.get(k) : null),
    setProperty: (k, v) => properties.set(k, String(v)),
  };
}

module.exports = { createEmulator, ID_BASE };
