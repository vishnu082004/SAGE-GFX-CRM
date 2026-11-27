const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');
const ExcelJS = require('exceljs');

/**
 * Report export: PDF, Excel (xlsx) and CSV.
 *
 * Every format is rendered from the same neutral document built by toDocument(),
 * so the three files always carry identical content:
 *   SAGE branding · report title · selected month · employee/client/department
 *   · filters · summary · detailed sections · generated date
 *
 * NO INTERNAL IDS. Records are identified by their human codes (EMP001, CL001,
 * PRJ001, TSK0001) and names. Database ids and content sheet ids never reach a
 * document — toDocument() only ever copies named, whitelisted fields.
 */

const BRAND = { name: 'SAGE CRM', company: 'Sage GFX', blue: '#3F7ED1', purple: '#C07DF4', ink: '#14161A', muted: '#6B7280', line: '#E2E5EC', zebra: '#F6F7FB' };
const TZ = 'Asia/Kolkata';

// Sage GFX logo (transparent PNG, dark lettering for the white page). Loaded once;
// if the file is missing the exports still work with the text branding alone.
const LOGO = (() => {
  try {
    return fs.readFileSync(path.join(__dirname, '..', 'assets', 'sage-gfx-logo-dark.png'));
  } catch {
    return null;
  }
})();
const LOGO_RATIO = 233 / 348; // height / width of the PNG

// ---------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fmtDate = (key) => {
  if (!key) return '';
  const [y, m, d] = String(key).slice(0, 10).split('-');
  return `${Number(d)} ${MONTHS[Number(m) - 1]} ${y}`;
};
const fmtDateTime = (v) => (v ? new Intl.DateTimeFormat('en-GB', { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(v)) : '');
const fmtTime = (v) => (v ? new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(v)) : '');
const fmtMinutes = (m) => {
  if (m === null || m === undefined) return '';
  const h = Math.floor(m / 60);
  const r = m % 60;
  return h ? `${h}h ${String(r).padStart(2, '0')}m` : `${r}m`;
};
const human = (s) => (s ? String(s).replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase()) : '');
const pct = (v) => (v === null || v === undefined ? 'n/a' : `${v}%`);
const yesNo = (b) => (b ? 'Yes' : '');
const coded = (code, name) => (code ? `${name} (${code})` : name || '');

// ---------------------------------------------------------------------------
// Neutral document
// ---------------------------------------------------------------------------

const TITLES = {
  employee: 'Employee Monthly Report',
  client: 'Client Monthly Report',
  department: 'Department Monthly Report',
};

function taskSummary(s) {
  return [
    ['Total tasks', s.total],
    ['Completed', s.completed],
    ['Pending', s.pending],
    ['In progress', s.inProgress],
    ['Overdue', s.overdue],
    ['Due today', s.dueToday],
    ['Cancelled', s.cancelled],
    ['Completion rate', pct(s.completionRate)],
    ['Completed during the month', s.completedInMonth],
  ];
}

const TASK_COLUMNS = (withAssignee) => [
  { label: 'Code', w: 1 }, { label: 'Task', w: 3 }, { label: 'Client', w: 1.6 }, { label: 'Project', w: 1.6 },
  ...(withAssignee ? [{ label: 'Assignee', w: 1.4 }] : []),
  { label: 'Status', w: 1.3 }, { label: 'Priority', w: 0.8 }, { label: 'Due', w: 1 }, { label: 'Completed', w: 1.4 }, { label: 'Overdue', w: 0.7 },
];
const taskCells = (t, withAssignee) => [
  t.taskCode || '', t.title, t.client?.name || '', t.project?.name || '',
  ...(withAssignee ? [t.assignee ? coded(t.assignee.employeeCode, t.assignee.name) : 'Unassigned'] : []),
  human(t.status), human(t.priority), fmtDate(t.dueDate), fmtDateTime(t.completedAt), yesNo(t.overdue),
];

function toDocument(report, { filterLabels = [], generatedAt = new Date() } = {}) {
  const doc = {
    brand: BRAND,
    title: TITLES[report.type],
    type: report.type,
    month: report.period.label,
    monthKey: report.period.month,
    generatedAt,
    generatedLabel: fmtDateTime(generatedAt),
    subjectLines: [],
    filterLabels,
    summary: [],
    sections: [],
  };

  if (report.type === 'employee') {
    const e = report.subject;
    doc.subject = coded(e.employeeCode, e.name);
    doc.subjectLines = [['Employee', doc.subject], ['Designation', e.designation || ''], ['Department', e.department || ''], ['Role', human(e.role)]];
    const a = report.summary.attendance;
    doc.summary = [
      ...taskSummary(report.summary.tasks),
      ['Working days', a.workingDays],
      ['Working duration', fmtMinutes(a.workingMinutes)],
      ['Average per working day', fmtMinutes(a.averageMinutesPerDay)],
      ['Absent days', a.absentDays],
      ['Missed logouts', a.missedLogouts],
      ['Clients worked on', report.summary.clients],
      ['Projects', report.summary.projects],
      ['Content items', report.summary.content],
      ['Revisions assigned', report.summary.revisions],
    ];
    doc.sections = [
      { title: 'Tasks', columns: TASK_COLUMNS(false), rows: report.tasks.map((t) => taskCells(t, false)) },
      {
        title: 'Attendance (login / logout)',
        columns: [{ label: 'Date', w: 1.2 }, { label: 'Status', w: 1.2 }, { label: 'First login', w: 1 }, { label: 'Last logout', w: 1 }, { label: 'Worked', w: 1 }, { label: 'Sessions', w: 0.8 }, { label: 'Missed logouts', w: 1 }],
        rows: report.attendance.map((d) => [fmtDate(d.date), human(d.status), fmtTime(d.firstLoginAt), d.lastLogoutAt ? fmtTime(d.lastLogoutAt) : (d.status === 'active' ? 'In session' : ''), fmtMinutes(d.workedMinutes), d.sessions, d.missedLogouts]),
      },
      {
        title: 'Clients worked on',
        columns: [{ label: 'Code', w: 1 }, { label: 'Client', w: 3 }, { label: 'Tasks', w: 1 }, { label: 'Content', w: 1 }],
        rows: report.clients.map((c) => [c.clientCode || '', c.name, c.tasks, c.content]),
      },
      {
        title: 'Projects',
        columns: [{ label: 'Code', w: 1 }, { label: 'Project', w: 3 }, { label: 'Client', w: 2 }, { label: 'Status', w: 1.3 }, { label: 'Tasks in month', w: 1 }, { label: 'Team member', w: 1 }],
        rows: report.projects.map((p) => [p.projectCode || '', p.name, p.client || '', human(p.status), p.tasksInMonth, yesNo(p.member)]),
      },
      {
        title: 'Content',
        columns: [{ label: 'Date', w: 1 }, { label: 'Topic', w: 3 }, { label: 'Client', w: 1.6 }, { label: 'Platform', w: 1 }, { label: 'Type', w: 0.9 }, { label: 'Stage', w: 1.4 }, { label: 'Client approval', w: 1.3 }, { label: 'Revisions', w: 0.8 }, { label: 'Role', w: 1.2 }],
        rows: report.content.map((c) => [fmtDate(c.contentDate), c.topic || '', c.client || '', c.platform || '', c.contentType || '', human(c.status), human(c.approvalStatus), c.revisionCount, c.role]),
      },
      {
        title: 'Revisions',
        columns: [{ label: '#', w: 0.5 }, { label: 'Kind', w: 0.7 }, { label: 'Content', w: 2 }, { label: 'Client', w: 1.4 }, { label: 'Feedback', w: 3 }, { label: 'Status', w: 1 }, { label: 'Requested', w: 1.4 }, { label: 'Completed', w: 1.4 }],
        rows: report.revisions.map((x) => [x.revisionNumber, human(x.kind), x.content || '', x.client || '', x.feedback || '', human(x.status), fmtDateTime(x.createdAt), fmtDateTime(x.completionDate)]),
      },
    ];
  }

  if (report.type === 'client') {
    const c = report.subject;
    doc.subject = coded(c.clientCode, c.name);
    doc.subjectLines = [['Client', doc.subject], ['Status', human(c.status)], ['Contact', c.contactPerson || ''], ['Client since', fmtDate(c.startDate)]];
    const s = report.summary;
    doc.summary = [
      ['Projects', s.projects.total],
      ['Active projects', s.projects.active],
      ['Completed projects', s.projects.completed],
      ...taskSummary(s.tasks),
      ['Content items', s.content.total],
      ['Approved content', s.content.approved],
      ['Published content', s.content.published],
      ['Awaiting approval', s.content.awaitingApproval],
      ['Revisions', s.revisions],
      ['Team members involved', s.team],
      ['Communications', s.communications.total],
      ...Object.entries(s.communications.byType).map(([k, v]) => [`  ${human(k)}`, v]),
    ];
    doc.sections = [
      {
        title: 'Projects',
        columns: [{ label: 'Code', w: 1 }, { label: 'Project', w: 3 }, { label: 'Department', w: 1.5 }, { label: 'Status', w: 1.3 }, { label: 'Priority', w: 0.9 }, { label: 'Start', w: 1 }, { label: 'End', w: 1 }, { label: 'Tasks in month', w: 1 }],
        rows: report.projects.map((p) => [p.projectCode || '', p.name, p.department || '', human(p.status), human(p.priority), fmtDate(p.startDate), fmtDate(p.endDate), p.tasksInMonth]),
      },
      { title: 'Tasks', columns: TASK_COLUMNS(true), rows: report.tasks.map((t) => taskCells(t, true)) },
      {
        title: 'Content',
        columns: [{ label: 'Date', w: 1 }, { label: 'Topic', w: 3 }, { label: 'Platform', w: 1 }, { label: 'Type', w: 0.9 }, { label: 'Stage', w: 1.4 }, { label: 'Client approval', w: 1.3 }, { label: 'Published', w: 1 }, { label: 'Revisions', w: 0.8 }, { label: 'SMM owner', w: 1.3 }, { label: 'Production', w: 1.3 }],
        rows: report.content.map((x) => [fmtDate(x.contentDate), x.topic || '', x.platform || '', x.contentType || '', human(x.status), human(x.approvalStatus), fmtDate(x.publishedDate), x.revisionCount, x.smmOwner || '', x.designer || '']),
      },
      {
        title: 'Revisions',
        columns: [{ label: '#', w: 0.5 }, { label: 'Kind', w: 0.7 }, { label: 'Content', w: 2 }, { label: 'Feedback', w: 3 }, { label: 'Status', w: 1 }, { label: 'Recorded by', w: 1.3 }, { label: 'Assigned to', w: 1.3 }, { label: 'Requested', w: 1.4 }],
        rows: report.revisions.map((x) => [x.revisionNumber, human(x.kind), x.content || '', x.feedback || '', human(x.status), x.recordedBy || '', x.assignedTo || '', fmtDateTime(x.createdAt)]),
      },
      {
        title: 'Team involved',
        columns: [{ label: 'Employee', w: 2.5 }, { label: 'Involvement', w: 3 }, { label: 'Tasks', w: 1 }, { label: 'Content', w: 1 }],
        rows: report.team.map((t) => [coded(t.employeeCode, t.name), t.roles, t.tasks, t.content]),
      },
      {
        title: 'Communication',
        columns: [{ label: 'Date', w: 1 }, { label: 'Time', w: 0.6 }, { label: 'Type', w: 0.9 }, { label: 'Message', w: 3.2 }, { label: 'Notes', w: 2 }, { label: 'Project', w: 1.3 }, { label: 'Content', w: 1.3 }, { label: 'Added by', w: 1.2 }, { label: 'Follow-up', w: 1 }],
        rows: report.communications.map((x) => [fmtDate(x.commDate), x.commTime || '', human(x.commType), x.message || '', x.notes || '', x.project || '', x.content || '', x.addedBy || '', fmtDate(x.followUpDate)]),
      },
    ];
  }

  if (report.type === 'department') {
    doc.subject = report.subject.name;
    doc.subjectLines = [['Department', report.subject.name], ['Description', report.subject.description || '']];
    doc.summary = [
      ...taskSummary(report.summary.tasks),
      ['Active employees', report.summary.employees],
      ['Clients served', report.summary.clients],
      ['Unassigned tasks', report.summary.unassignedTasks],
    ];
    const workloadColumns = (first) => [
      { label: first, w: 2.6 }, { label: 'Total', w: 0.8 }, { label: 'Completed', w: 1 }, { label: 'Pending', w: 0.9 }, { label: 'In progress', w: 1 },
      { label: 'Overdue', w: 0.9 }, { label: 'Completion rate', w: 1.2 },
    ];
    const workloadCells = (name, s) => [name, s.total, s.completed, s.pending, s.inProgress, s.overdue, pct(s.completionRate)];
    doc.sections = [
      {
        title: 'Employee workload',
        columns: workloadColumns('Employee'),
        rows: report.employeeWorkload.map((e) => workloadCells(`${coded(e.employeeCode, e.name)}${e.inDepartment ? '' : ' — other department'}`, e)),
      },
      { title: 'Client workload', columns: workloadColumns('Client'), rows: report.clientWorkload.map((c) => workloadCells(coded(c.clientCode, c.name), c)) },
      { title: 'Tasks', columns: TASK_COLUMNS(true), rows: report.tasks.map((t) => taskCells(t, true)) },
    ];
  }

  return doc;
}

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------

/** Quotes as needed and neutralises spreadsheet formula injection. */
function csvCell(v) {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[",\r\n]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

function toCsv(doc) {
  const lines = [];
  const row = (cells) => lines.push(cells.map(csvCell).join(','));
  row([`${BRAND.name} — ${BRAND.company}`]);
  row([doc.title]);
  row(['Month', doc.month]);
  doc.subjectLines.forEach(([k, v]) => row([k, v]));
  doc.filterLabels.forEach(([k, v]) => row([`Filter: ${k}`, v]));
  row(['Generated', doc.generatedLabel]);
  lines.push('');
  row(['Summary']);
  doc.summary.forEach(([k, v]) => row([k.trim(), v]));
  for (const section of doc.sections) {
    lines.push('');
    row([`${section.title} (${section.rows.length})`]);
    row(section.columns.map((c) => c.label));
    if (!section.rows.length) row(['No records for this month.']);
    section.rows.forEach((r) => row(r));
  }
  // BOM so Excel opens UTF-8 (names, ₹, em dashes) correctly.
  return Buffer.from(`﻿${lines.join('\r\n')}\r\n`, 'utf8');
}

// ---------------------------------------------------------------------------
// Excel
// ---------------------------------------------------------------------------

async function toXlsx(doc) {
  const wb = new ExcelJS.Workbook();
  wb.creator = `${BRAND.name} (${BRAND.company})`;
  wb.created = doc.generatedAt;
  wb.title = `${doc.title} — ${doc.month}`;

  const argb = (hex) => `FF${hex.replace('#', '')}`;
  const header = (ws) => {
    ws.addRow([`${BRAND.name}`]).font = { bold: true, size: 16, color: { argb: argb(BRAND.blue) } };
    ws.addRow([BRAND.company]).font = { color: { argb: argb(BRAND.muted) } };
    ws.addRow([doc.title]).font = { bold: true, size: 13 };
    ws.addRow(['Month', doc.month]);
    doc.subjectLines.forEach(([k, v]) => ws.addRow([k, v]));
    doc.filterLabels.forEach(([k, v]) => ws.addRow([`Filter: ${k}`, v]));
    ws.addRow(['Generated', doc.generatedLabel]);
    ws.addRow([]);
  };

  const summary = wb.addWorksheet('Summary');
  header(summary);
  if (LOGO) {
    const logoId = wb.addImage({ buffer: LOGO, extension: 'png' });
    summary.addImage(logoId, { tl: { col: 2.3, row: 0.3 }, ext: { width: 150, height: Math.round(150 * LOGO_RATIO) } });
  }
  summary.addRow(['Summary']).font = { bold: true, size: 12 };
  doc.summary.forEach(([k, v]) => summary.addRow([k.trim(), v]));
  summary.getColumn(1).width = 34;
  summary.getColumn(2).width = 40;

  const used = new Set(['Summary']);
  for (const section of doc.sections) {
    // Excel sheet names: ≤31 chars, no []:*?/\ , unique.
    let name = section.title.replace(/[[\]:*?/\\]/g, '-').slice(0, 31);
    for (let i = 2; used.has(name); i += 1) name = `${section.title.slice(0, 27)} (${i})`;
    used.add(name);

    const ws = wb.addWorksheet(name);
    header(ws);
    const headRow = ws.addRow(section.columns.map((c) => c.label));
    headRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    headRow.eachCell((cell) => { cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argb(BRAND.blue) } }; });
    const first = headRow.number;
    if (!section.rows.length) ws.addRow(['No records for this month.']).font = { italic: true, color: { argb: argb(BRAND.muted) } };
    section.rows.forEach((r) => ws.addRow(r));
    if (section.rows.length) {
      ws.autoFilter = { from: { row: first, column: 1 }, to: { row: first + section.rows.length, column: section.columns.length } };
    }
    ws.views = [{ state: 'frozen', ySplit: first }];
    section.columns.forEach((c, i) => { ws.getColumn(i + 1).width = Math.max(10, Math.round(c.w * 11)); });
  }

  return Buffer.from(await wb.xlsx.writeBuffer());
}

// ---------------------------------------------------------------------------
// PDF
// ---------------------------------------------------------------------------

function toPdf(doc) {
  return new Promise((resolve, reject) => {
    const pdf = new PDFDocument({
      size: 'A4',
      layout: 'landscape',
      margin: 36,
      bufferPages: true,
      compress: process.env.REPORT_PDF_COMPRESS !== 'false',
      info: { Title: `${doc.title} — ${doc.month}`, Author: `${BRAND.name} (${BRAND.company})`, Subject: doc.subject, CreationDate: doc.generatedAt },
    });
    const chunks = [];
    pdf.on('data', (c) => chunks.push(c));
    pdf.on('end', () => resolve(Buffer.concat(chunks)));
    pdf.on('error', reject);

    const left = pdf.page.margins.left;
    const width = pdf.page.width - left - pdf.page.margins.right;
    const bottom = () => pdf.page.height - pdf.page.margins.bottom - 24;

    // --- title block ---
    pdf.rect(0, 0, pdf.page.width, 6).fill(BRAND.blue);
    pdf.rect(pdf.page.width * 0.7, 0, pdf.page.width * 0.3, 6).fill(BRAND.purple);
    if (LOGO) {
      const logoW = 110;
      pdf.image(LOGO, left + width - logoW, 16, { width: logoW });
    }
    pdf.fillColor(BRAND.blue).font('Helvetica-Bold').fontSize(20).text(BRAND.name, left, 26);
    pdf.fillColor(BRAND.muted).font('Helvetica').fontSize(10).text(BRAND.company, left, 50);
    pdf.fillColor(BRAND.ink).font('Helvetica-Bold').fontSize(16).text(doc.title, left, 70);
    pdf.font('Helvetica').fontSize(11).fillColor(BRAND.ink).text(doc.month, left, 90);

    let y = 112;
    const meta = [...doc.subjectLines, ...doc.filterLabels.map(([k, v]) => [`Filter: ${k}`, v]), ['Generated', doc.generatedLabel]];
    meta.forEach(([k, v]) => {
      pdf.font('Helvetica-Bold').fontSize(9).fillColor(BRAND.muted).text(k, left, y, { width: 110 });
      pdf.font('Helvetica').fontSize(9).fillColor(BRAND.ink).text(String(v ?? ''), left + 115, y, { width: width - 115, lineBreak: false, ellipsis: true });
      y += 14;
    });

    // --- summary: two columns of label/value ---
    y += 8;
    pdf.font('Helvetica-Bold').fontSize(12).fillColor(BRAND.blue).text('Summary', left, y);
    y += 18;
    const half = Math.ceil(doc.summary.length / 2);
    const colW = width / 2;
    doc.summary.forEach(([k, v], i) => {
      const col = i < half ? 0 : 1;
      const rowY = y + (i < half ? i : i - half) * 15;
      const x = left + col * colW;
      if ((i < half ? i : i - half) % 2 === 0) pdf.rect(x, rowY - 3, colW - 12, 15).fill(BRAND.zebra);
      pdf.font('Helvetica').fontSize(9).fillColor(BRAND.muted).text(k.trim(), x + 6, rowY, { width: colW * 0.6 });
      pdf.font('Helvetica-Bold').fontSize(9).fillColor(BRAND.ink).text(String(v ?? ''), x + colW * 0.6, rowY, { width: colW * 0.35, align: 'right' });
    });
    y += half * 15 + 16;

    // --- detail tables ---
    const rowH = 16;
    for (const section of doc.sections) {
      const totalW = section.columns.reduce((s, c) => s + c.w, 0);
      const widths = section.columns.map((c) => (c.w / totalW) * width);

      const drawHeader = () => {
        pdf.rect(left, y, width, rowH + 2).fill(BRAND.blue);
        let x = left;
        section.columns.forEach((c, i) => {
          pdf.font('Helvetica-Bold').fontSize(8).fillColor('#FFFFFF').text(c.label, x + 4, y + 5, { width: widths[i] - 8, lineBreak: false, ellipsis: true });
          x += widths[i];
        });
        y += rowH + 2;
      };
      const newPage = () => { pdf.addPage(); y = pdf.page.margins.top; };

      if (y + 22 + rowH * 3 > bottom()) newPage();
      pdf.font('Helvetica-Bold').fontSize(12).fillColor(BRAND.blue).text(`${section.title} (${section.rows.length})`, left, y);
      y += 20;
      drawHeader();

      if (!section.rows.length) {
        pdf.font('Helvetica-Oblique').fontSize(9).fillColor(BRAND.muted).text('No records for this month.', left + 4, y + 4);
        y += rowH + 12;
        continue;
      }

      section.rows.forEach((r, ri) => {
        if (y + rowH > bottom()) { newPage(); drawHeader(); }
        if (ri % 2 === 1) pdf.rect(left, y, width, rowH).fill(BRAND.zebra);
        let x = left;
        r.forEach((cell, i) => {
          pdf.font('Helvetica').fontSize(8).fillColor(BRAND.ink)
            .text(String(cell ?? ''), x + 4, y + 4, { width: widths[i] - 8, height: rowH - 4, lineBreak: false, ellipsis: true });
          x += widths[i];
        });
        y += rowH;
      });
      y += 14;
    }

    // --- footer on every page ---
    const range = pdf.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i += 1) {
      pdf.switchToPage(i);
      // Text placed inside the bottom margin makes pdfkit start a new page, which
      // added two blank pages per real page. Lift the margin while drawing the footer.
      const savedBottom = pdf.page.margins.bottom;
      pdf.page.margins.bottom = 0;
      const fy = pdf.page.height - savedBottom - 8;
      pdf.moveTo(left, fy - 6).lineTo(left + width, fy - 6).strokeColor(BRAND.line).lineWidth(0.5).stroke();
      pdf.font('Helvetica').fontSize(8).fillColor(BRAND.muted)
        .text(`${BRAND.name} · ${doc.title} · ${doc.month} · ${doc.subject}`, left, fy, { width: width * 0.7, lineBreak: false, ellipsis: true })
        .text(`Generated ${doc.generatedLabel} · Page ${i - range.start + 1} of ${range.count}`, left + width * 0.5, fy, { width: width * 0.5, align: 'right', lineBreak: false });
      pdf.page.margins.bottom = savedBottom;
    }

    pdf.end();
  });
}

// ---------------------------------------------------------------------------

const FORMATS = {
  pdf: { render: toPdf, mime: 'application/pdf', ext: 'pdf' },
  xlsx: { render: toXlsx, mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', ext: 'xlsx' },
  csv: { render: async (d) => toCsv(d), mime: 'text/csv; charset=utf-8', ext: 'csv' },
};

function fileName(doc, ext) {
  const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
  return `sage-${doc.type}-report-${slug(doc.subject)}-${doc.monthKey}.${ext}`;
}

async function exportReport(report, format, options) {
  const f = FORMATS[format];
  const doc = toDocument(report, options);
  const buffer = await f.render(doc);
  return { buffer, mime: f.mime, fileName: fileName(doc, f.ext), document: doc };
}

module.exports = { exportReport, toDocument, toCsv, toXlsx, toPdf, FORMATS };
