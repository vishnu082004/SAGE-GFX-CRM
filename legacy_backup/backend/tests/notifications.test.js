/**
 * Phase 13 — notifications: every trigger, reminders, read/unread, and access.
 *
 *   npm run test:notifications
 *
 * Own backend on :5067 wired to the Apps Script emulator (for the content
 * workflow triggers). Dates are relative to today in the business timezone.
 */
const { PrismaClient } = require('@prisma/client');
const { purgeActivityLogs } = require('./support/purgeActivity');
const bcrypt = require('bcryptjs');
const { createEmulator } = require('./support/appsScriptEmulator');
const { startBackend } = require('./support/backendProcess');

const prisma = new PrismaClient();
const SECRET = 'notif-emulator-secret-0123456789abcdef';
const P = 'zzn_';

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

const TODAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
const day = (n) => new Date(Date.parse(`${TODAY}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const safeFinal = (min) => { let n = min; while (new Date(`${day(n - 2)}T00:00:00Z`).getUTCDay() === 0) n += 1; return day(n); };

async function cleanup() {
  const users = await prisma.user.findMany({ where: { username: { startsWith: P } }, select: { id: true } });
  const ids = users.map((u) => u.id);
  const contents = await prisma.content.findMany({ where: { contentTopic: { startsWith: 'ZZN' } }, select: { id: true } });
  const tasks = await prisma.task.findMany({ where: { OR: [{ title: { contains: 'ZZN' } }, { assigneeId: { in: ids } }, { contentId: { in: contents.map((c) => c.id) } }] }, select: { id: true } });
  const taskIds = tasks.map((t) => t.id);
  await prisma.task.updateMany({ where: { parentTaskId: { in: taskIds } }, data: { parentTaskId: null } });
  await prisma.task.deleteMany({ where: { id: { in: taskIds } } });
  await prisma.content.deleteMany({ where: { id: { in: contents.map((c) => c.id) } } });
  await prisma.notification.deleteMany({ where: { userId: { in: ids } } });
  await purgeActivityLogs(prisma, { where: { description: { contains: 'ZZN' } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
  await prisma.client.deleteMany({ where: { name: { startsWith: 'ZZN' } } });
}

async function makeUser(username, { dept = null, role = 'employee' } = {}) {
  const r = await prisma.role.findUniqueOrThrow({ where: { name: role } });
  const d = dept ? await prisma.department.findUniqueOrThrow({ where: { name: dept } }) : null;
  return prisma.user.create({
    data: { name: `ZZN ${username}`, username: P + username, email: `${P}${username}@sage.local`, passwordHash: await bcrypt.hash('Notif@12345', 12), roleId: r.id, departmentId: d?.id ?? null },
  });
}

(async () => {
  await cleanup();
  const emu = createEmulator({ secret: SECRET });
  const url = await emu.start();
  const backend = await startBackend({ port: 5067, env: { GOOGLE_APPS_SCRIPT_URL: url, GOOGLE_APPS_SCRIPT_SECRET: SECRET, CONTENT_SHEET_CACHE_MS: '0', CONTENT_SHEET_REFRESH_MS: '0', WEEKLY_OFF_DAYS: '0' } });
  BASE = backend.base;

  try {
    const login = async (u, pw = 'Notif@12345') => (await call('POST', '/auth/login', { body: { identifier: u, password: pw } })).data?.token;
    // A dedicated admin, so the seeded admin's real notifications are untouched.
    const boss = await makeUser('boss', { role: 'admin' });
    const anu = await makeUser('anu');
    const bala = await makeUser('bala');
    const smm = await makeUser('smm', { dept: 'SMM' });
    const designer = await makeUser('designer', { dept: 'Graphic Design' });
    const editor = await makeUser('editor', { dept: 'Video / Reel Editing' });
    const gone = await makeUser('gone');
    await prisma.user.update({ where: { id: gone.id }, data: { status: 'inactive' } });

    const A = await login(P + 'boss');
    const ANU = await login(P + 'anu');
    const BALA = await login(P + 'bala');
    const S = await login(P + 'smm');
    const D = await login(P + 'designer');
    const E = await login(P + 'editor');
    const client = await prisma.client.create({ data: { name: 'ZZN Studio' } });

    const inbox = async (token, q = '') => (await call('GET', `/notifications?limit=100${q}`, { token })).data;
    const ofType = async (token, type, taskId) =>
      (await inbox(token)).notifications.filter((n) => n.type === type && (!taskId || n.link === `/tasks/${taskId}`));

    // =======================================================================
    console.log('\n[1] New task');
    // =======================================================================
    const t1 = (await call('POST', '/tasks', { token: A, body: { title: 'ZZN Brochure', clientId: client.id, assigneeId: anu.id, dueDate: day(10) } })).data.task;
    const anuNew = await ofType(ANU, 'new_task', t1.id);
    check(anuNew.length === 1 && anuNew[0].isRead === false && anuNew[0].link === `/tasks/${t1.id}` && /ZZN Brochure/.test(anuNew[0].title),
      'assignee gets an unread "new task" linking to the task', anuNew);
    check((await ofType(BALA, 'new_task')).length === 0, 'someone else gets nothing');
    check((await inbox(A)).notifications.length === 0, 'the admin who created it is not notified about their own action');
    const self = (await call('POST', '/tasks', { token: A, body: { title: 'ZZN Admin self task', assigneeId: boss.id } })).data.task;
    check((await ofType(A, 'new_task', self.id)).length === 0, 'assigning a task to yourself creates no notification');
    await call('POST', '/tasks', { token: A, body: { title: 'ZZN For inactive', assigneeId: anu.id } });

    // =======================================================================
    console.log('\n[2] Task assignment and reassignment');
    // =======================================================================
    const t2 = (await call('POST', '/tasks', { token: A, body: { title: 'ZZN Unassigned first', clientId: client.id } })).data.task;
    await call('PATCH', `/tasks/${t2.id}/assign`, { token: A, body: { assigneeId: anu.id } });
    check((await ofType(ANU, 'task_assigned', t2.id)).length === 1, 'assigning an unassigned task -> "task assigned" to the assignee');
    await call('PATCH', `/tasks/${t2.id}/assign`, { token: A, body: { assigneeId: bala.id } });
    const toBala = await ofType(BALA, 'reassignment', t2.id);
    const toAnu = await ofType(ANU, 'reassignment', t2.id);
    check(toBala.length === 1 && /reassigned to you/i.test(toBala[0].title) && /from ZZN anu/.test(toBala[0].message), 'new assignee: "reassigned to you" (names the previous assignee)', toBala);
    check(toAnu.length === 1 && /now assigned to ZZN bala/.test(toAnu[0].message), 'previous assignee: told who has it now', toAnu);
    await call('PUT', `/tasks/${t2.id}`, { token: A, body: { assigneeId: null } });
    check((await ofType(BALA, 'reassignment', t2.id)).some((n) => /Task unassigned/.test(n.title)), 'unassigning notifies the person removed');
    await call('PATCH', `/tasks/${t2.id}/assign`, { token: A, body: { assigneeId: gone.id } });
    const toGone = await prisma.notification.count({ where: { userId: gone.id } });
    check(toGone === 0, 'inactive users are never notified (assignment to them was refused anyway)');

    // =======================================================================
    console.log('\n[3] Approval, revision and completion on tasks');
    // =======================================================================
    await call('PATCH', `/tasks/${t1.id}/status`, { token: ANU, body: { status: 'pending_approval' } });
    check((await ofType(A, 'approval_update', t1.id)).length === 1, 'assignee submits for approval -> creator gets "approval update"');
    await call('PATCH', `/tasks/${t1.id}/status`, { token: A, body: { status: 'revision_required' } });
    check((await ofType(ANU, 'revision_request', t1.id)).length === 1, 'admin requires a revision -> assignee gets "revision request"');
    await call('PATCH', `/tasks/${t1.id}/status`, { token: ANU, body: { status: 'completed' } });
    const done = await ofType(A, 'task_completed', t1.id);
    check(done.length === 1 && /ZZN anu/.test(done[0].message), 'assignee completes -> creator gets "task completed" naming who', done);
    check((await ofType(ANU, 'task_completed', t1.id)).length === 0, 'the person who completed it is not notified');

    // =======================================================================
    console.log('\n[4] Approaching deadline and overdue reminders');
    // =======================================================================
    const mk = async (title, due, extra = {}) => (await call('POST', '/tasks', { token: A, body: { title, assigneeId: bala.id, dueDate: due, ...extra } })).data.task;
    const dToday = await mk('ZZN Due today', day(0), { dueTime: '16:30' });
    const dTomorrow = await mk('ZZN Due tomorrow', day(1));
    const dLater = await mk('ZZN Due in 3 days', day(3));
    const dOver = await mk('ZZN Overdue', day(-2));
    const dOverDone = await mk('ZZN Overdue but done', day(-2));
    const dOverCancelled = await mk('ZZN Overdue but cancelled', day(-2));
    await call('PATCH', `/tasks/${dOverDone.id}/status`, { token: A, body: { status: 'completed' } });
    await call('PATCH', `/tasks/${dOverCancelled.id}/status`, { token: A, body: { status: 'cancelled' } });

    let appr = await ofType(BALA, 'deadline_approaching');
    check(appr.some((n) => n.link === `/tasks/${dToday.id}` && /Due today/.test(n.title) && /16:30/.test(n.message)), 'due today -> reminder (with time)');
    check(appr.some((n) => n.link === `/tasks/${dTomorrow.id}` && /Due tomorrow/.test(n.title)), 'due tomorrow -> reminder');
    check(!appr.some((n) => n.link === `/tasks/${dLater.id}`), 'due in 3 days -> no reminder yet');
    const over = await ofType(BALA, 'overdue');
    check(over.length === 1 && over[0].link === `/tasks/${dOver.id}` && over[0].message.includes(day(-2)), 'overdue open task -> "overdue" with its due date', over);
    check(!over.some((n) => [`/tasks/${dOverDone.id}`, `/tasks/${dOverCancelled.id}`].includes(n.link)), 'completed / cancelled overdue tasks -> no reminder');

    for (let i = 0; i < 3; i += 1) await call('GET', '/notifications/unread-count', { token: BALA });
    const reminderRows = await prisma.notification.count({ where: { userId: bala.id, type: { in: ['deadline_approaching', 'overdue'] } } });
    check(reminderRows === 3, 'repeated sweeps do not duplicate reminders (still 3)', reminderRows);

    await call('PUT', `/tasks/${dLater.id}`, { token: A, body: { dueDate: day(1) } });
    appr = await ofType(BALA, 'deadline_approaching');
    check(appr.filter((n) => n.link === `/tasks/${dLater.id}`).length === 1, 'moving a deadline closer creates a fresh reminder');
    await call('PUT', `/tasks/${dTomorrow.id}`, { token: A, body: { dueDate: day(0) } });
    appr = await ofType(BALA, 'deadline_approaching');
    check(appr.filter((n) => n.link === `/tasks/${dTomorrow.id}`).length === 2, 'a changed due date is a new reminder (keyed by due date)');

    // =======================================================================
    console.log('\n[5] Production task, approval update and revision request (content workflow)');
    // =======================================================================
    const act = (token, id, action, body = {}) => call('POST', `/content/${id}/actions/${action}`, { token, body });
    const c = (await call('POST', '/content', { token: S, body: { contentDate: day(1), clientId: client.id, platform: 'Instagram', topic: 'ZZN Festive reel', contentType: 'Reel', finalDeadline: safeFinal(10) } })).data.item;
    await act(S, c.id, 'submit_plan');
    await act(A, c.id, 'record_plan_feedback', { decision: 'changes_requested', feedback: 'Brighter colours' });
    const planRev = await ofType(S, 'revision_request');
    check(planRev.length === 1 && /Brighter colours/.test(planRev[0].message) && planRev[0].link === '/content', 'plan changes (recorded by admin) -> SMM owner gets "revision request"', planRev);
    await act(S, c.id, 'submit_plan');
    await act(A, c.id, 'record_plan_feedback', { decision: 'approved' });
    check((await ofType(S, 'approval_update')).some((n) => /approved the plan/.test(n.title)), 'plan approved -> SMM owner gets "approval update"');

    await act(S, c.id, 'assign_production', { designerId: designer.id });
    const prodTask = await prisma.task.findFirst({ where: { contentId: (await prisma.content.findUnique({ where: { sheetRowId: c.id } })).id, parentTaskId: { not: null } } });
    const prod = await ofType(D, 'production_task');
    check(prod.length === 1 && prod[0].link === `/tasks/${prodTask.id}` && /Production deadline/.test(prod[0].message), 'designer gets "production task" linking to the production task', prod);
    await act(S, c.id, 'assign_production', { designerId: editor.id });
    check((await ofType(E, 'production_task')).length === 1, 'reassigned to the editor -> editor gets "production task"');
    check((await ofType(D, 'reassignment')).some((n) => /reassigned to ZZN editor/.test(n.message)), 'previous designer gets "reassignment"');
    check((await ofType(S, 'production_task')).length === 0, 'the SMM who assigned it is not notified');

    await act(E, c.id, 'submit_production', { note: 'v1 ready' });
    check((await ofType(S, 'approval_update')).some((n) => /Ready for SMM review/.test(n.title) && /v1 ready/.test(n.message)), 'editor submits -> SMM owner gets "approval update"');
    await act(S, c.id, 'smm_review', { decision: 'changes_requested', feedback: 'Tighter cuts' });
    const smmRev = await ofType(E, 'revision_request');
    check(smmRev.length === 1 && smmRev[0].link === `/tasks/${prodTask.id}` && /Tighter cuts/.test(smmRev[0].message), 'SMM changes -> editor gets "revision request" linked to the task', smmRev);
    await act(E, c.id, 'submit_production');
    await act(S, c.id, 'smm_review', { decision: 'approved' });
    check((await ofType(E, 'approval_update')).some((n) => /SMM approved/.test(n.title)), 'SMM approval -> editor gets "approval update"');
    await act(S, c.id, 'record_final_feedback', { decision: 'changes_requested', feedback: 'New logo please' });
    check((await ofType(E, 'revision_request')).some((n) => /Client requested a revision/.test(n.title) && /New logo please/.test(n.message)), 'client revision -> editor gets "revision request"');
    await act(E, c.id, 'submit_production');
    await act(S, c.id, 'smm_review', { decision: 'approved' });
    await act(S, c.id, 'record_final_feedback', { decision: 'approved' });
    check((await ofType(E, 'approval_update')).some((n) => /Client approved/.test(n.title)), 'client approval -> editor gets "approval update"');
    await act(S, c.id, 'publish', {});
    check((await ofType(E, 'approval_update')).some((n) => /Published/.test(n.title)), 'publish -> editor gets "approval update"');
    const smmSelf = (await inbox(S)).notifications.filter((n) => /Published|SMM approved|Client approved: /.test(n.title));
    check(smmSelf.length === 0, 'the SMM owner is never notified about steps they performed themselves', smmSelf.map((n) => n.title));

    const payload = await inbox(E);
    check(payload.notifications.every((n) => !('relatedContentId' in n) && !('relatedTaskId' in n) && !('dedupeKey' in n) && !String(n.link).includes(String(c.id)) || String(n.link).startsWith('/tasks/')),
      'no internal ids, content sheet ids or dedupe keys in the payload');

    // =======================================================================
    console.log('\n[6] Read / unread behaviour');
    // =======================================================================
    let first = await inbox(BALA);
    const startUnread = first.unreadCount;
    check(startUnread === first.notifications.filter((n) => !n.isRead).length && startUnread > 3, `unread count matches the list (${startUnread})`);
    const cnt = (await call('GET', '/notifications/unread-count', { token: BALA })).data.unreadCount;
    check(cnt === startUnread, 'unread-count endpoint agrees');

    const target = first.notifications[0];
    let r = await call('PATCH', `/notifications/${target.id}/read`, { token: BALA });
    check(r.status === 200 && r.data.notification.isRead && r.data.notification.readAt && r.data.unreadCount === startUnread - 1, 'mark as read: isRead, readAt set, count −1');
    r = await call('PATCH', `/notifications/${target.id}/read`, { token: BALA });
    check(r.data.unreadCount === startUnread - 1, 'marking an already-read notification again is harmless');
    const unreadOnly = await inbox(BALA, '&status=unread');
    const readOnly = await inbox(BALA, '&status=read');
    check(unreadOnly.notifications.every((n) => !n.isRead) && !unreadOnly.notifications.some((n) => n.id === target.id), 'filter status=unread');
    check(readOnly.notifications.length === 1 && readOnly.notifications[0].id === target.id, 'filter status=read');
    r = await call('PATCH', `/notifications/${target.id}/unread`, { token: BALA });
    check(r.data.notification.isRead === false && r.data.notification.readAt === null && r.data.unreadCount === startUnread, 'mark as unread restores it');

    const paged = await call('GET', '/notifications?limit=2&page=2', { token: BALA });
    check(paged.data.notifications.length === 2 && paged.data.pagination.total === first.notifications.length && paged.data.pagination.hasPrev, 'pagination');
    const typed = await inbox(BALA, '&type=overdue');
    check(typed.notifications.length === 1 && typed.notifications.every((n) => n.type === 'overdue'), 'filter by type');
    const sorted = first.notifications.map((n) => new Date(n.createdAt).getTime());
    check(sorted.every((t, i) => i === 0 || t <= sorted[i - 1]), 'newest first');

    r = await call('PATCH', '/notifications/read-all', { token: BALA });
    check(r.status === 200 && r.data.updated === startUnread && r.data.unreadCount === 0, `mark all as read (${startUnread} updated)`);
    check((await call('GET', '/notifications/unread-count', { token: BALA })).data.unreadCount === 0, 'unread count is now 0');
    check((await inbox(ANU)).unreadCount > 0, 'marking all read for Bala did not touch Anu');

    // =======================================================================
    console.log('\n[7] Only your own notifications');
    // =======================================================================
    const anuFirst = (await inbox(ANU)).notifications[0];
    check((await call('PATCH', `/notifications/${anuFirst.id}/read`, { token: BALA })).status === 404, "Bala marking Anu's notification read -> 404");
    check((await call('PATCH', `/notifications/${anuFirst.id}/unread`, { token: BALA })).status === 404, "...or unread -> 404");
    check((await prisma.notification.findUnique({ where: { id: anuFirst.id } })).isRead === false, "Anu's notification unchanged");
    const balaIds = new Set((await inbox(BALA)).notifications.map((n) => n.id));
    const anuIds = (await inbox(ANU)).notifications.map((n) => n.id);
    check(anuIds.every((id) => !balaIds.has(id)), 'lists never overlap between users');
    const adminList = await inbox(A);
    const allOwn = await prisma.notification.findMany({ where: { id: { in: adminList.notifications.map((n) => n.id) } }, select: { userId: true } });
    check(allOwn.every((n) => n.userId === boss.id), 'an admin also sees only their own notifications');
    check((await call('GET', '/notifications?userId=' + anu.id, { token: A })).data.notifications.every((n) => !anuIds.includes(n.id)), 'a userId query parameter is ignored');
    check((await call('GET', '/notifications')).status === 401, 'unauthenticated -> 401');
    check((await call('PATCH', '/notifications/abc/read', { token: BALA })).status === 400, 'malformed id -> 400');

    console.log('\n[8] Notifications are part of the change');
    const before = await prisma.notification.count({ where: { userId: anu.id } });
    const failing = await call('POST', '/tasks', { token: A, body: { title: 'ZZN Bad', assigneeId: anu.id, startDate: day(5), dueDate: day(1) } });
    check(failing.status === 400 && (await prisma.notification.count({ where: { userId: anu.id } })) === before, 'a rejected change creates no notification');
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
