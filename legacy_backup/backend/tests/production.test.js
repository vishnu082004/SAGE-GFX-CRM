/**
 * Phase 12 — production automation, end to end through the content workflow.
 *
 *   npm run test:production
 *
 * Own backend on :5065 (WEEKLY_OFF_DAYS=0 pinned) wired to the Apps Script
 * emulator. No dates are hardcoded: every date is derived from today in the
 * business timezone, including the month- and year-boundary cases. The pure
 * rules are covered in depth by tests/productionDeadline.test.js.
 */
const { PrismaClient } = require('@prisma/client');
const { purgeActivityLogs } = require('./support/purgeActivity');
const bcrypt = require('bcryptjs');
const { createEmulator } = require('./support/appsScriptEmulator');
const { startBackend } = require('./support/backendProcess');

const prisma = new PrismaClient();
const SECRET = 'prod-emulator-secret-0123456789abcdef';
const P = 'zzp_';

let BASE;
let passed = 0;
let failed = 0;
const check = (cond, m, extra) => {
  if (cond) { passed++; console.log('  PASS -', m); }
  else { failed++; console.log('  FAIL -', m, extra !== undefined ? ':: ' + JSON.stringify(extra).slice(0, 500) : ''); }
};

async function call(method, path, { token, body } = {}) {
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  let json = null;
  try { json = await res.json(); } catch { /* empty */ }
  return { status: res.status, body: json, data: json?.data };
}

// --- dates, all relative to today in the business timezone -----------------
const DAY = 86400000;
const TODAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
const key = (d) => d.toISOString().slice(0, 10);
const parse = (k) => new Date(`${k}T00:00:00Z`);
const shift = (k, n) => key(new Date(parse(k).getTime() + n * DAY));
const isSunday = (k) => parse(k).getUTCDay() === 0;

/** Independent restatement of the rules, for expectations (Sunday off). */
function expectedProduction(finalKey) {
  let d = shift(finalKey, -2);
  while (isSunday(d)) d = shift(d, -1);
  return d < TODAY ? TODAY : d;
}
/** First offset >= min where the final − 2 day is (or is not) a Sunday. */
function offsetWhere(min, wantSunday) {
  let n = min;
  while (isSunday(shift(TODAY, n - 2)) !== wantSunday) n += 1;
  return n;
}

async function cleanup() {
  const users = await prisma.user.findMany({ where: { username: { startsWith: P } }, select: { id: true } });
  const ids = users.map((u) => u.id);
  const contents = await prisma.content.findMany({ where: { contentTopic: { startsWith: 'ZZP' } }, select: { id: true } });
  const contentIds = contents.map((c) => c.id);
  const tasks = await prisma.task.findMany({ where: { OR: [{ contentId: { in: contentIds } }, { assigneeId: { in: ids } }, { title: { contains: 'ZZP' } }] }, select: { id: true } });
  const taskIds = tasks.map((t) => t.id);
  await prisma.task.updateMany({ where: { parentTaskId: { in: taskIds } }, data: { parentTaskId: null } });
  await prisma.task.deleteMany({ where: { id: { in: taskIds } } });
  await prisma.content.deleteMany({ where: { id: { in: contentIds } } });
  await purgeActivityLogs(prisma, { where: { description: { contains: 'ZZP' } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
  await prisma.client.deleteMany({ where: { name: { startsWith: 'ZZP' } } });
}

async function makeUser(username, department) {
  const role = await prisma.role.findUniqueOrThrow({ where: { name: 'employee' } });
  const dept = await prisma.department.findUniqueOrThrow({ where: { name: department } });
  return prisma.user.create({
    data: { name: `ZZP ${username}`, username: P + username, email: `${P}${username}@sage.local`, passwordHash: await bcrypt.hash('Prod@12345', 12), roleId: role.id, departmentId: dept.id },
  });
}

(async () => {
  await cleanup();
  const emu = createEmulator({ secret: SECRET });
  const url = await emu.start();
  const backend = await startBackend({
    // Not 5060/5061: those are on the Fetch spec's "bad ports" list (SIP), and
    // Node's fetch refuses to connect to them.
    port: 5065,
    env: { GOOGLE_APPS_SCRIPT_URL: url, GOOGLE_APPS_SCRIPT_SECRET: SECRET, CONTENT_SHEET_CACHE_MS: '0', CONTENT_SHEET_REFRESH_MS: '0', WEEKLY_OFF_DAYS: '0', BUSINESS_TIMEZONE: 'Asia/Kolkata' },
  });
  BASE = backend.base;

  try {
    const login = async (u) => (await call('POST', '/auth/login', { body: { identifier: P + u, password: 'Prod@12345' } })).data?.token;
    const smm = await makeUser('smm', 'SMM');
    const designer = await makeUser('designer', 'Graphic Design');
    const editor = await makeUser('editor', 'Video / Reel Editing');
    const webdev = await makeUser('webdev', 'Web Development');
    const S = await login('smm');
    const smmDept = await prisma.department.findUniqueOrThrow({ where: { name: 'SMM' } });
    const client = await prisma.client.create({ data: { name: 'ZZP Cafe' } });

    const act = (id, action, body = {}) => call('POST', `/content/${id}/actions/${action}`, { token: S, body });

    /** Creates content and walks it to Plan Approved. */
    async function approvedContent(topic, fields = {}) {
      const r = await call('POST', '/content', { token: S, body: { contentDate: shift(TODAY, 1), clientId: client.id, platform: 'Instagram', topic: `ZZP ${topic}`, ...fields } });
      if (r.status !== 201) throw new Error(`create failed: ${JSON.stringify(r.body)}`);
      const id = r.data.item.id;
      await act(id, 'submit_plan');
      await act(id, 'record_plan_feedback', { decision: 'approved' });
      return id;
    }
    const mirrorOf = (id) => prisma.content.findUnique({ where: { sheetRowId: id } });
    const tasksOf = async (id) => prisma.task.findMany({ where: { contentId: (await mirrorOf(id)).id }, orderBy: { id: 'asc' } });

    console.log(`\n(today in business timezone: ${TODAY})`);

    // =======================================================================
    console.log('\n[1] Normal dates — task contents and parent/child link');
    // =======================================================================
    const n = offsetWhere(12, false);
    const finalN = shift(TODAY, n);
    const c1 = await approvedContent('Reel launch', { contentType: 'Reel', caption: 'New cold brew', finalDeadline: finalN });
    let r = await act(c1, 'assign_production', { designerId: designer.id });
    check(r.status === 200 && r.data.item.status === 'in_production', 'assign to a graphic designer -> In Production');
    check(r.data.item.designDeadline === shift(finalN, -2), `production deadline ${shift(finalN, -2)} = final ${finalN} − 2 days`, r.data.item.designDeadline);

    let tasks = await tasksOf(c1);
    const parent = tasks.find((t) => t.parentTaskId === null);
    const child = tasks.find((t) => t.parentTaskId !== null);
    check(tasks.length === 2 && parent && child, 'exactly two tasks: a parent and a production subtask', tasks.length);
    check(child.parentTaskId === parent.id, 'Parent Task: the production task points at the parent');
    check(child.clientId === client.id, 'Client');
    check(child.contentId === parent.contentId && child.contentId === (await mirrorOf(c1)).id, 'Related Content (both tasks linked to the content item)');
    check(/Reel launch/.test(child.title) && /Content: ZZP Reel launch/.test(child.description), 'Content (topic in title and description)', child.title);
    check(/Reel/.test(child.title) && /Content type: Reel/.test(child.description), 'Content Type', child.description);
    check(child.departmentId === designer.departmentId, 'Department = the assignee’s department (Graphic Design)');
    check(child.assigneeId === designer.id, 'Assignee');
    check(key(child.dueDate) === shift(finalN, -2), 'Production Deadline stored as the due date');
    check(child.priority === 'medium', 'Priority derived from lead time (medium)', child.priority);
    check(/Final deadline: /.test(child.description) && /Production deadline: /.test(child.description), 'description explains both deadlines');
    check(parent.assigneeId === smm.id && parent.departmentId === smmDept.id && key(parent.dueDate) === finalN && parent.status === 'in_progress',
      'parent task: SMM owner, SMM department, due on the final deadline, in progress', parent);
    check(r.data.item.productionTask?.id === child.id && r.data.item.parentTask?.id === parent.id, 'content item exposes both tasks');

    const childView = await call('GET', `/tasks/${child.id}`, { token: S });
    const parentView = await call('GET', `/tasks/${parent.id}`, { token: S });
    check(childView.data?.task?.parentTask?.id === parent.id, 'task API: the child shows its parent');
    check(parentView.data?.task?.subtasks?.some((s) => s.id === child.id), 'task API: the parent lists the child as a subtask');

    console.log('\n[2] Video / reel editor, reassignment keeps one child task');
    r = await act(c1, 'assign_production', { designerId: editor.id });
    tasks = await tasksOf(c1);
    const children = tasks.filter((t) => t.parentTaskId !== null);
    check(r.status === 200 && children.length === 1 && children[0].id === child.id, 'reassigning updates the same production task (no duplicate)');
    check(children[0].assigneeId === editor.id && children[0].departmentId === editor.departmentId, 'assignee and department switch to the video/reel editor');
    const hist = await prisma.taskHistory.findMany({ where: { taskId: child.id } });
    check(hist.some((h) => h.fieldName === 'assignee' && h.newValue === 'ZZP editor'), 'reassignment recorded in task history');

    console.log('\n[3] Only production staff can be assigned');
    const c3 = await approvedContent('Web person', { finalDeadline: finalN });
    r = await act(c3, 'assign_production', { designerId: webdev.id });
    check(r.status === 400 && r.body.code === 'NOT_PRODUCTION_STAFF', 'Web Development employee -> 400 NOT_PRODUCTION_STAFF', r.body);
    check((await tasksOf(c3)).length === 0 && (await mirrorOf(c3)).status === 'plan_approved', 'no tasks created, stage unchanged');

    // =======================================================================
    console.log('\n[4] Missing date');
    // =======================================================================
    const c4 = await approvedContent('No deadline');
    r = await act(c4, 'assign_production', { designerId: designer.id });
    check(r.status === 400 && r.body.code === 'FINAL_DEADLINE_REQUIRED' && /final deadline/i.test(r.body.message), 'no final deadline -> 400 FINAL_DEADLINE_REQUIRED', r.body);
    check((await tasksOf(c4)).length === 0 && (await mirrorOf(c4)).status === 'plan_approved', 'nothing created, stage unchanged');
    const sheetRow = emu.sheet().rows.find((row) => row[0] === c4);
    check(sheetRow[7] === 'Plan Approved' && !sheetRow[11], 'the Google Sheet was not touched either');
    check((await call('GET', '/content/production-deadline', { token: S })).body.code === 'FINAL_DEADLINE_REQUIRED', 'preview without a date -> FINAL_DEADLINE_REQUIRED');

    // =======================================================================
    console.log('\n[5] Invalid date');
    // =======================================================================
    for (const bad of ['2026-02-30', '2026-13-01', '2026-04-31', 'next friday', '10/09/2026']) {
      const created = await call('POST', '/content', { token: S, body: { contentDate: shift(TODAY, 1), clientId: client.id, platform: 'Instagram', topic: 'ZZP bad', finalDeadline: bad } });
      check(created.status === 400, `create with final deadline "${bad}" -> 400`, created.body);
      const preview = await call('GET', `/content/production-deadline?finalDeadline=${encodeURIComponent(bad)}`, { token: S });
      check(preview.status === 400 && preview.body.code === 'INVALID_DATE', `preview "${bad}" -> INVALID_DATE`, preview.body);
    }
    const upd = await call('PUT', `/content/${c1}`, { token: S, body: { finalDeadline: '2027-02-29' } });
    check(upd.status === 400, 'update final deadline to 29 Feb in a non-leap year -> 400');

    // =======================================================================
    console.log('\n[6] Past date');
    // =======================================================================
    const cPast = await approvedContent('Already late', { finalDeadline: shift(TODAY, -1) });
    r = await act(cPast, 'assign_production', { designerId: designer.id });
    check(r.status === 400 && r.body.code === 'FINAL_DEADLINE_PASSED', 'final deadline yesterday -> 400 FINAL_DEADLINE_PASSED', r.body);
    check((await tasksOf(cPast)).length === 0, 'no tasks created');

    const cToday = await approvedContent('Due today', { finalDeadline: TODAY });
    r = await act(cToday, 'assign_production', { designerId: designer.id });
    const todayChild = (await tasksOf(cToday)).find((t) => t.parentTaskId);
    check(r.status === 200 && key(todayChild.dueDate) === TODAY && todayChild.priority === 'urgent', 'final deadline today -> production due today, urgent', todayChild);
    check(r.data.history.some((h) => h.fieldName === 'note' && /standard 2-day production window/.test(h.newValue)), 'compressed window explained in content history');

    // =======================================================================
    console.log('\n[7] Weekend date');
    // =======================================================================
    const w = offsetWhere(5, true);
    const finalW = shift(TODAY, w);
    const cWeekend = await approvedContent('Weekend', { finalDeadline: finalW });
    r = await act(cWeekend, 'assign_production', { designerId: designer.id });
    const weekendChild = (await tasksOf(cWeekend)).find((t) => t.parentTaskId);
    check(isSunday(shift(finalW, -2)), `fixture: ${shift(finalW, -2)} (final − 2) is a Sunday`);
    check(key(weekendChild.dueDate) === shift(finalW, -3) && parse(key(weekendChild.dueDate)).getUTCDay() === 6,
      `Sunday is an off day -> production moved EARLIER to Saturday ${shift(finalW, -3)}`, key(weekendChild.dueDate));
    check(r.data.history.some((h) => h.fieldName === 'note' && /weekly off day/.test(h.newValue)), 'off-day adjustment explained in content history');

    // =======================================================================
    console.log('\n[8] Month boundary (dynamic)');
    // =======================================================================
    const [ty, tm] = TODAY.split('-').map(Number);
    const monthStart = key(new Date(Date.UTC(ty, tm + 1, 1))); // 1st of the month after next: always in the future
    const cMonth = await approvedContent('Month boundary', { finalDeadline: monthStart });
    await act(cMonth, 'assign_production', { designerId: designer.id });
    const monthChild = (await tasksOf(cMonth)).find((t) => t.parentTaskId);
    const monthDue = key(monthChild.dueDate);
    check(monthDue === expectedProduction(monthStart), `final ${monthStart} -> production ${expectedProduction(monthStart)}`, monthDue);
    check(monthDue.slice(0, 7) !== monthStart.slice(0, 7), 'the production deadline falls in the previous month');
    const preview = await call('GET', `/content/production-deadline?finalDeadline=${monthStart}`, { token: S });
    check(preview.data?.productionDeadline === monthDue, 'preview endpoint agrees with the created task');

    // =======================================================================
    console.log('\n[9] Year boundary (dynamic)');
    // =======================================================================
    const newYear = `${ty + 1}-01-01`;
    const cYear = await approvedContent('Year boundary', { finalDeadline: newYear });
    await act(cYear, 'assign_production', { designerId: designer.id });
    const yearChild = (await tasksOf(cYear)).find((t) => t.parentTaskId);
    const yearDue = key(yearChild.dueDate);
    check(yearDue === expectedProduction(newYear), `final ${newYear} -> production ${expectedProduction(newYear)}`, yearDue);
    check(yearDue.startsWith(`${ty}-12-`), `the production deadline is in December ${ty}`);
    const secondJan = `${ty + 1}-01-02`;
    const p2 = await call('GET', `/content/production-deadline?finalDeadline=${secondJan}`, { token: S });
    check(p2.data?.productionDeadline === expectedProduction(secondJan), `preview ${secondJan} -> ${expectedProduction(secondJan)}`, p2.data);

    // =======================================================================
    console.log('\n[10] Final deadline changes after production starts');
    // =======================================================================
    const later = shift(TODAY, offsetWhere(n + 7, false));
    const moved = await call('PUT', `/content/${c1}`, { token: S, body: { finalDeadline: later } });
    const [p10, c10] = [(await tasksOf(c1)).find((t) => !t.parentTaskId), (await tasksOf(c1)).find((t) => t.parentTaskId)];
    check(moved.status === 200 && moved.data.item.designDeadline === shift(later, -2), 'content production deadline recomputed', moved.data?.item?.designDeadline);
    check(key(c10.dueDate) === shift(later, -2) && key(p10.dueDate) === later, 'production task and parent due dates both moved');
    check((await prisma.taskHistory.findMany({ where: { taskId: c10.id, fieldName: 'dueDate' } })).length >= 1, 'due-date change recorded in task history');

    const snapshot = key(c10.dueDate);
    const toPast = await call('PUT', `/content/${c1}`, { token: S, body: { finalDeadline: shift(TODAY, -3) } });
    const cleared = await call('PUT', `/content/${c1}`, { token: S, body: { finalDeadline: null } });
    const stillChild = (await tasksOf(c1)).find((t) => t.parentTaskId);
    check(toPast.status === 400 && toPast.body.code === 'FINAL_DEADLINE_PASSED', 'moving the final deadline into the past during production -> 400', toPast.body);
    check(cleared.status === 400 && cleared.body.code === 'FINAL_DEADLINE_REQUIRED', 'removing the final deadline during production -> 400', cleared.body);
    // Read through the script: Sheets stores typed dates as Date values.
    const sheetFinal = emu.call({ secret: SECRET, action: 'get', id: c1 }).data.finalDeadline;
    check(key(stillChild.dueDate) === snapshot && sheetFinal === later, 'rejected changes left the task and the sheet untouched', { due: key(stillChild.dueDate), snapshot, sheetFinal, later });

    // =======================================================================
    console.log('\n[11] Completion closes both tasks');
    // =======================================================================
    const E = await login('editor');
    await call('POST', `/content/${c1}/actions/submit_production`, { token: E, body: {} });
    await act(c1, 'smm_review', { decision: 'approved' });
    await act(c1, 'record_final_feedback', { decision: 'approved' });
    let fin = await tasksOf(c1);
    check(fin.find((t) => t.parentTaskId).status === 'completed' && fin.find((t) => !t.parentTaskId).status === 'in_progress', 'client approval completes the production task; parent still open');
    await act(c1, 'publish', { postLink: 'https://instagram.com/p/zzp' });
    fin = await tasksOf(c1);
    check(fin.every((t) => t.status === 'completed'), 'publishing completes the parent task');

    console.log('\n[12] Access');
    const W = await login('webdev');
    check((await call('GET', `/content/production-deadline?finalDeadline=${finalN}`, { token: W })).status === 403, 'preview is for content managers only (403)');
  } catch (e) {
    failed++;
    console.error('UNEXPECTED:', e);
  } finally {
    await cleanup().catch((e) => console.error('cleanup failed', e));
    await backend.stop();
    await emu.stop();
    await prisma.$disconnect();
  }

  console.log(`\n================  ${passed} passed, ${failed} failed  ================\n`);
  if (failed) process.exitCode = 1;
})();
