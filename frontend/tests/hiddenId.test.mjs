/**
 * The sheet ID appears in the Content Calendar grid, but is not shown in
 * content detail/form surfaces or used as a browser route.
 *
 * Bundles the real Content Calendar components with esbuild, renders them to
 * HTML with React's server renderer using a sentinel sheet ID, and fails if the
 * sentinel appears anywhere in the markup — text, attributes, data-*, links.
 *
 *   npm test   (from frontend/)
 */
import { build } from 'esbuild';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const outDir = path.join(here, '.tmp');
const outFile = path.join(outDir, 'hidden-id-bundle.mjs');

const SENTINEL = 918273645;

const entry = `
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { AuthContext } from './src/context/AuthContext.jsx';
import { ContentCalendarGrid, ContentTable, ContentDetailView, WorkflowStepper } from './src/components/content/ContentViews.jsx';
import ContentForm from './src/components/content/ContentForm.jsx';
import { CommunicationTable, CommunicationDetailView } from './src/components/communications/CommunicationViews.jsx';
import CommunicationForm from './src/components/communications/CommunicationForm.jsx';
export { React, renderToStaticMarkup, MemoryRouter, AuthContext, ContentCalendarGrid, ContentTable, ContentDetailView, WorkflowStepper, ContentForm, CommunicationTable, CommunicationDetailView, CommunicationForm };
`;

await build({
  stdin: { contents: entry, resolveDir: root, loader: 'jsx' },
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: outFile,
  loader: { '.js': 'jsx', '.jsx': 'jsx' },
  jsx: 'transform',
  logLevel: 'error',
  // CommonJS dependencies bundled into ESM need a require shim.
  banner: { js: "import { createRequire } from 'module'; const require = createRequire(import.meta.url);" },
});

const m = await import(pathToFileURL(outFile).href);
const h = m.React.createElement;
// Components with <Link> need a router, as in the app.
const inRouter = (el) => h(m.AuthContext.Provider, { value: { user: { id: 1, department: { name: 'SMM' } }, role: 'admin', hasRole: () => true } }, h(m.MemoryRouter, null, el));

let passed = 0;
let failed = 0;
const check = (cond, msg, extra) => {
  if (cond) { passed++; console.log('  PASS -', msg); }
  else { failed++; console.log('  FAIL -', msg, extra ? `:: ${String(extra).slice(0, 300)}` : ''); }
};

const item = {
  id: SENTINEL,
  contentDate: '2026-09-20',
  platform: 'Instagram',
  contentType: 'Reel',
  department: 'SEO',
  topic: 'Diwali offer',
  caption: 'Light up your Diwali',
  notes: 'Use brand kit',
  postLink: 'https://instagram.com/p/abc',
  client: { id: 4, name: 'Bakery' },
  smmOwner: { id: 5, name: 'Priya' },
  designer: { id: 6, name: 'Ravi' },
  status: 'revision_requested',
  approvalStatus: 'changes_requested',
  clientFeedback: 'Change the CTA',
  revisionCount: 2,
  designDeadline: '2026-09-18',
  finalDeadline: '2026-09-20',
  publishedDate: null,
  productionTask: { id: 12, taskCode: 'TSK0012', status: 'revision_required', priority: 'high', dueDate: '2026-09-18', assignee: { id: 6, name: 'Ravi' } },
  parentTask: { id: 11, taskCode: 'TSK0011', status: 'in_progress', priority: 'medium', dueDate: '2026-09-20', assignee: { id: 5, name: 'Priya' } },
  createdAt: '2026-09-10T10:00:00.000Z',
  updatedAt: '2026-09-15T10:00:00.000Z',
};

const detail = {
  item,
  history: [
    { fieldName: 'created', oldValue: null, newValue: 'Planned for Bakery', changedAt: '2026-09-10T10:00:00.000Z', changedBy: { id: 5, name: 'Priya' } },
    { fieldName: 'status', oldValue: 'SMM Review', newValue: 'Revision Requested', changedAt: '2026-09-15T10:00:00.000Z', changedBy: { id: 5, name: 'Priya' } },
  ],
  revisions: [
    { revisionNumber: 2, kind: 'final', feedback: 'Change the CTA', status: 'open', createdAt: '2026-09-15T10:00:00.000Z', submittedBy: { id: 5, name: 'Priya' }, assignedTo: { id: 6, name: 'Ravi' } },
  ],
  permissions: { canEdit: true, canDelete: true, actions: ['submit_production'] },
  communications: [
    { id: 31, commType: 'whatsapp', message: 'Client liked the draft', commDate: '2026-09-14', commTime: '11:20', followUpDate: null, addedBy: { id: 5, name: 'Priya' } },
  ],
};

// A communication linked to content: content.id is the hidden sheet ID.
const communication = {
  id: 31,
  commType: 'whatsapp',
  message: 'Client liked the draft',
  notes: 'Send final by Friday',
  commDate: '2026-09-14',
  commTime: '11:20',
  followUpDate: '2026-09-19',
  followUpDue: false,
  createdAt: '2026-09-14T06:00:00.000Z',
  updatedAt: '2026-09-14T06:00:00.000Z',
  client: { id: 4, name: 'Bakery', clientCode: 'CL004' },
  project: { id: 9, name: 'Festive campaign', projectCode: 'PRJ009' },
  content: { id: SENTINEL, topic: 'Diwali offer', platform: 'Instagram', contentDate: '2026-09-20' },
  addedBy: { id: 5, name: 'Priya' },
  canEdit: true,
};

const options = { clients: [{ id: 4, name: 'Bakery' }], people: [{ id: 6, name: 'Ravi', department: 'Graphic Design' }] };
const noop = () => {};

// [element, text that proves the item really rendered]
const renders = {
  'calendar grid': [h(m.ContentCalendarGrid, { month: '2026-09', items: [item], onOpen: noop }), 'Diwali offer'],
  'list table': [h(m.ContentTable, { items: [item], onOpen: noop }), 'Diwali offer'],
  'detail view': [h(m.ContentDetailView, { detail }), 'Client liked the draft'],
  // Form inputs are uncontrolled, so their values are not in server markup; the
  // field labels prove the form rendered with the item.
  'edit form': [h(m.ContentForm, { item, options, onClose: noop, onSaved: noop }), 'Edit content'],
  'communication table': [h(m.CommunicationTable, { items: [communication], onOpen: noop }), 'Diwali offer'],
  'communication detail': [h(m.CommunicationDetailView, { communication }), 'Diwali offer'],
  'communication edit form': [h(m.CommunicationForm, { communication, onClose: noop, onSaved: noop }), 'Edit communication'],
  'communication form with content default': [h(m.CommunicationForm, { defaults: { clientId: 4, contentId: SENTINEL }, onClose: noop, onSaved: noop }), 'Log communication'],
};

// Negative control: prove the check would catch a leak.
const Leaky = ({ it }) => h('span', { 'data-ref': it.id }, it.topic);
const leakHtml = m.renderToStaticMarkup(h(Leaky, { it: item }));
check(leakHtml.includes(String(SENTINEL)), 'control: a component that renders the ID IS detected by this test');

console.log('\n[ID scope] rendering content detail and form surfaces with sheet ID', SENTINEL);
for (const [name, [element, proof]] of Object.entries(renders)) {
  const html = m.renderToStaticMarkup(inRouter(element));
  check(html.includes(proof), `${name} rendered the item`);
  check(!html.includes(String(SENTINEL)), `${name}: the sheet ID does not appear in the markup`, html.match(new RegExp(`.{0,80}${SENTINEL}.{0,40}`))?.[0]);
}
const departmentCalendar = m.renderToStaticMarkup(h(m.ContentCalendarGrid, { month: '2026-09', items: [item], onOpen: noop }));
const departmentTable = m.renderToStaticMarkup(h(m.ContentTable, { items: [item], onOpen: noop }));
check(departmentCalendar.includes('department-seo') && departmentCalendar.includes('SEO'), 'calendar card shows the blue SEO label');
check(departmentTable.includes('department-seo') && departmentTable.includes('SEO'), 'list row shows the blue SEO label');
const unassignedTable = m.renderToStaticMarkup(h(m.ContentTable, { items: [{ ...item, department: null }], onOpen: noop }));
check(unassignedTable.includes('department-unassigned') && unassignedTable.includes('Unassigned'), 'legacy rows show the Unassigned label');

// Phase 21: a Post Link typed straight into the Google Sheet is untrusted text.
// It becomes a link only when it is http(s); script URLs are shown as text.
console.log('\n[Security] post links coming from the sheet');
for (const evil of ['javascript:alert(document.cookie)', ' JavaScript:alert(1)', 'data:text/html,<script>alert(1)</script>', 'vbscript:msgbox(1)']) {
  const html = m.renderToStaticMarkup(inRouter(h(m.ContentDetailView, { detail: { ...detail, item: { ...detail.item, postLink: evil } } })));
  check(!/href="\s*(javascript|data|vbscript):/i.test(html) && !/<script>/i.test(html), `"${evil.trim().slice(0, 24)}…" is not rendered as a link or markup`);
}
const safe = m.renderToStaticMarkup(inRouter(h(m.ContentDetailView, { detail })));
check(safe.includes('href="https://instagram.com/p/abc"'), 'a normal https post link is still a clickable link');

// Source-level guard: the calendar page must not route items by ID.
const app = fs.readFileSync(path.join(root, 'src/App.jsx'), 'utf8');
check(!/path=["']\/content\/:/.test(app), 'no /content/:id route exists (the ID never enters a URL)');

fs.rmSync(outDir, { recursive: true, force: true });
console.log(`\n================  ${passed} passed, ${failed} failed  ================\n`);
if (failed) process.exitCode = 1;
