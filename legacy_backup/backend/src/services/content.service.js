const env = require('../config/env');
const { prisma } = require('../config/database');
const ApiError = require('../utils/ApiError');
const sheet = require('../integrations/googleSheets/contentSheetClient');
const activity = require('./activity.service');
const production = require('./production.service');
const notifications = require('./notification.service');
const { isAdmin } = require('../utils/access');
const { businessDateKey } = require('./attendance.service');

/**
 * Content Calendar + SMM workflow.
 *
 * WHERE DATA LIVES
 *   Google Sheet  — the calendar the team reads and may edit by hand. It is the
 *                   source of truth for the five retained fields: date,
 *                   client, platform, and topic. Legacy planning details remain
 *                   in the CRM mirror for existing workflow screens.
 *   MySQL mirror  — one `content` row per sheet row, keyed by the sheet ID. It
 *                   is the source of truth for the WORKFLOW (stage, client
 *                   decision, revisions, history, production task), because
 *                   those need foreign keys and an audit trail. Workflow values
 *                   are kept in the CRM mirror; the five-column sheet has no
 *                   workflow columns.
 *
 * WRITE ORDER
 *   Sheet first, then one DB transaction. If the sheet write fails nothing is
 *   changed. If the DB transaction fails after the sheet succeeded, the sheet
 *   change is reverted (best effort) before the error is returned.
 *
 * THE ID
 *   The sheet's ID column is the item's `id` in this API. The frontend uses it
 *   for API calls and display it read-only in the calendar grid.
 */

// ---------------------------------------------------------------------------
// Workflow definition
// ---------------------------------------------------------------------------

const STAGE_LABELS = {
  planning: 'Planning',
  plan_review: 'Client Review (Plan)',
  plan_changes_requested: 'Changes Requested (Plan)',
  plan_approved: 'Plan Approved',
  in_production: 'In Production',
  smm_review: 'SMM Review',
  final_review: 'Client Review (Final)',
  revision_requested: 'Revision Requested',
  approved: 'Approved',
  published: 'Published',
  cancelled: 'Cancelled',
};

const APPROVAL_LABELS = {
  not_sent: 'Not Sent',
  pending: 'Awaiting Client',
  approved: 'Approved',
  changes_requested: 'Changes Requested',
};

/**
 * Every workflow action: which stages it may start from, and who may run it.
 * `manager` = admin or a content-manager department (SMM by default).
 * `designer` = the employee assigned to production for this item.
 */
const ACTIONS = {
  submit_plan: { from: ['planning', 'plan_changes_requested'], who: ['manager'] },
  record_plan_feedback: { from: ['plan_review'], who: ['manager'] },
  assign_production: { from: ['plan_approved', 'in_production', 'revision_requested'], who: ['manager'] },
  submit_production: { from: ['in_production', 'revision_requested'], who: ['manager', 'designer'] },
  smm_review: { from: ['smm_review'], who: ['manager'] },
  record_final_feedback: { from: ['final_review'], who: ['manager'] },
  publish: { from: ['approved'], who: ['manager'] },
  cancel: {
    from: ['planning', 'plan_review', 'plan_changes_requested', 'plan_approved', 'in_production', 'smm_review', 'final_review', 'revision_requested', 'approved'],
    who: ['manager'],
  },
};

const LOCKED_STAGES = ['published', 'cancelled'];
const TEXT_FIELDS = ['contentDate', 'department', 'platform', 'contentType', 'topic', 'caption', 'notes', 'postLink'];
const { DEPARTMENTS: CONTENT_DEPARTMENTS, CONTENT_CALENDAR_DEPARTMENTS, canonicalDepartmentName } = require('../constants/departments');
const SHEET_HEADERS = ['ID', 'Content Date', 'Client', 'Platform', 'Topic'];

function assertSheetHeaders(headers) {
  if (!Array.isArray(headers) || headers.length !== SHEET_HEADERS.length || headers.some((header, index) => header !== SHEET_HEADERS[index])) {
    throw new ApiError(502, 'The Content Calendar sheet must use the exact five-column schema. The sheet was left unchanged.', 'SHEET_SCHEMA_INVALID');
  }
}

// ---------------------------------------------------------------------------
// Access
// ---------------------------------------------------------------------------

function isManager(user) {
  return isAdmin(user) || user.role?.name === 'department_manager' || env.contentManagerDepartments.includes(String(user.department?.name || '').toLowerCase());
}

function canManageContent(user, mirror = null) {
  if (isAdmin(user)) return true;
  const department = canonicalDepartmentName(user.department?.name);
  return CONTENT_CALENDAR_DEPARTMENTS.includes(department) && isManager(user) && (!mirror || canSee(user, mirror));
}

function canCreateContent(user) {
  return isAdmin(user) || (canonicalDepartmentName(user.department?.name) === 'SMM' && isManager(user));
}

function assertCanCreateContent(user) {
  if (!canCreateContent(user)) throw ApiError.forbidden('Only SMM content managers can create calendar records', 'CONTENT_CREATE_FORBIDDEN');
}

function assertCanManageContent(user, mirror) {
  if (!canManageContent(user, mirror)) throw ApiError.forbidden('You cannot edit this content record', 'CONTENT_EDIT_FORBIDDEN');
}

function canSee(user, mirror) {
  if (user.role?.name === 'department_manager') return !!user.department?.name && canonicalDepartmentName(mirror.department) === canonicalDepartmentName(user.department.name);
  return isManager(user) || mirror.designerId === user.id || mirror.assignedToId === user.id;
}

function rolesFor(user, mirror) {
  const roles = [];
  if (isManager(user) && (user.role?.name !== 'department_manager' || canSee(user, mirror))) roles.push('manager');
  if (mirror.designerId && mirror.designerId === user.id) roles.push('designer');
  return roles;
}

function allowedActions(user, mirror) {
  const roles = rolesFor(user, mirror);
  return Object.entries(ACTIONS)
    .filter(([, def]) => def.from.includes(mirror.status) && def.who.some((r) => roles.includes(r)))
    .map(([name]) => name);
}

// ---------------------------------------------------------------------------
// Mapping
// ---------------------------------------------------------------------------

const MIRROR_INCLUDE = {
  client: { select: { id: true, name: true } },
  assignedTo: { select: { id: true, name: true } },
  designer: { select: { id: true, name: true } },
  // Tasks linked to a content item are created only by the workflow (the task
  // API cannot set content_id): the parent content task (parentTaskId null)
  // and its production subtask.
  tasks: {
    select: { id: true, taskCode: true, title: true, status: true, priority: true, dueDate: true, parentTaskId: true, assignee: { select: { id: true, name: true } } },
    orderBy: { id: 'desc' },
  },
};

const dateKey = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);
const dateFromKey = (k) => (k ? new Date(`${String(k).slice(0, 10)}T00:00:00.000Z`) : null);

/** API shape. `id` is the sheet ID; the mirror's own primary key is never exposed. */
function sheetDateKey(value) {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date && Number.isFinite(value.getTime())) return value.toISOString().slice(0, 10);

  const raw = String(value).trim();
  let match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  let year; let month; let day;
  if (match) {
    [, year, month, day] = match;
  } else {
    // Google Sheets may return a locale-formatted text date instead of a Date.
    // The Content Calendar uses dd.MM.yy for this legacy entry format.
    match = /^(\d{1,2})\.(\d{1,2})\.(\d{2}|\d{4})$/.exec(raw);
    if (!match) throw new ApiError(502, 'The Content Calendar contains an invalid content date.', 'SHEET_DATE_INVALID');
    day = match[1].padStart(2, '0');
    month = match[2].padStart(2, '0');
    year = match[3].length === 2 ? `20${match[3]}` : match[3];
  }

  const key = `${year}-${month}-${day}`;
  const parsed = new Date(`${key}T00:00:00.000Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== key) {
    throw new ApiError(502, 'The Content Calendar contains an invalid content date.', 'SHEET_DATE_INVALID');
  }
  return key;
}

function toItem(row, mirror) {
  const text = (field) => (row && row[field] !== undefined ? row[field] : mirror[field === 'topic' ? 'contentTopic' : field]);
  return {
    id: mirror.sheetRowId,
    contentDate: row ? sheetDateKey(row.contentDate) : dateKey(mirror.contentDate),
    clientName: row ? (row.client ?? null) : (mirror.clientName ?? mirror.client?.name ?? null),
    platform: text('platform') ?? null,
    // Department ownership is CRM-only; never derive it from the five-column
    // Sheet or clear it when the Apps Script record omits it.
    department: row?.department || mirror.department || null,
    contentType: text('contentType') ?? null,
    topic: text('topic') ?? null,
    caption: text('caption') ?? null,
    notes: text('notes') ?? null,
    postLink: text('postLink') ?? null,
    client: mirror.client,
    smmOwner: mirror.assignedTo,
    designer: mirror.designer,
    status: mirror.status,
    approvalStatus: mirror.approvalStatus,
    clientFeedback: mirror.feedback,
    revisionCount: mirror.revisionCount,
    designDeadline: dateKey(mirror.designDeadline),
    finalDeadline: dateKey(mirror.finalDeadline),
    publishedDate: dateKey(mirror.publishedDate),
    productionTask: pickTask(mirror.tasks, true),
    parentTask: pickTask(mirror.tasks, false),
    createdAt: row?.createdAt ?? mirror.createdAt,
    updatedAt: row?.updatedAt ?? mirror.updatedAt,
    // Keep the exact values returned by Apps Script alongside the richer CRM
    // model so the spreadsheet grid can render every existing sheet column.
    sheetRecord: row ? { ...row } : null,
  };
}

/** Latest non-cancelled task of the kind, else the latest of the kind. */
function pickTask(tasks = [], isSubtask) {
  const kind = tasks.filter((t) => Boolean(t.parentTaskId) === isSubtask);
  const task = kind.find((t) => t.status !== 'cancelled') || kind[0];
  if (!task) return null;
  const { parentTaskId, ...rest } = task;
  return { ...rest, dueDate: dateKey(rest.dueDate) };
}

/** Workflow values rendered for humans in the sheet. */
function sheetWorkflowFields(m) {
  return {
    status: STAGE_LABELS[m.status],
    approvalStatus: APPROVAL_LABELS[m.approvalStatus],
    clientFeedback: m.feedback ?? null,
    smmOwner: m.assignedTo?.name ?? null,
    designer: m.designer?.name ?? null,
    client: m.client?.name ?? null,
    designDeadline: dateKey(m.designDeadline),
    finalDeadline: dateKey(m.finalDeadline),
    publishedDate: dateKey(m.publishedDate),
    revisionCount: m.revisionCount,
  };
}

function mirrorTextFromRow(row, headers) {
  const mapped = {
    contentDate: dateFromKey(sheetDateKey(row.contentDate)),
    clientName: row.client ?? null,
    platform: row.platform ?? null,
    contentTopic: row.topic ?? null,
  };
  if (!headers || headers.includes('Department')) mapped.department = row.department || null;
  return mapped;
}

function validateSheetRows(rows, headers) {
  if (!Array.isArray(rows)) throw new ApiError(502, 'Google Sheets returned an invalid Content Calendar list.', 'SHEET_DATA_INVALID');
  assertSheetHeaders(headers);
  const seen = new Set();
  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index];
    const rowLabel = Number.isInteger(row?.id) ? `ID ${row.id}` : `record ${index + 1}`;
    const invalid = () => new ApiError(502, `Google Sheets returned invalid data for ${rowLabel}. No spreadsheet rows were synchronized.`, 'SHEET_DATA_INVALID');
    if (!row || typeof row !== 'object' || Array.isArray(row)) throw invalid();
    if (typeof row.id !== 'number' || !Number.isSafeInteger(row.id) || row.id <= 0 || row.id > 2147483647 || seen.has(row.id)) throw invalid();
    seen.add(row.id);
    if (typeof row.contentDate !== 'string') throw invalid();
    try { sheetDateKey(row.contentDate); } catch { throw invalid(); }
    if (typeof row.platform !== 'string' || !row.platform.trim() || row.platform.length > 50) throw invalid();
    if (typeof row.topic !== 'string' || !row.topic.trim() || row.topic.length > 200) throw invalid();
    if (row.client !== null && (typeof row.client !== 'string' || row.client.length > 150)) throw invalid();
  }
}

// ---------------------------------------------------------------------------
// Sync
// ---------------------------------------------------------------------------

/**
 * Brings mirrors in line with sheet rows:
 *   - a row with no mirror (added directly in the sheet) gets one, at Planning
 *   - a row whose planning text was edited in the sheet updates the mirror and
 *     records the change in history as made in Google Sheets
 * Mirrors with no sheet row are left untouched and simply not listed; a row
 * deleted by hand in the sheet does not silently destroy its workflow history.
 */
async function syncRows(rows, headers) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      return await prisma.$transaction(async (tx) => {
  const ids = rows.map((r) => r.id);
  const mirrors = await tx.content.findMany({ where: { sheetRowId: { in: ids } }, include: MIRROR_INCLUDE });
  const byId = new Map(mirrors.map((m) => [m.sheetRowId, m]));

  for (const row of rows) {
    const existing = byId.get(row.id);
    const text = mirrorTextFromRow(row, headers);

    const clientName = String(row.client || '').trim();
    const sheetClient = clientName
      ? await tx.client.findFirst({ where: { name: clientName }, select: { id: true, name: true } })
      : null;

    if (!existing) {
      const created = await tx.content.create({
        data: { sheetRowId: row.id, ...text, clientId: sheetClient?.id ?? null, lastSyncedAt: new Date(), history: { create: { fieldName: 'created', newValue: 'Imported from Google Sheets' } } },
        include: MIRROR_INCLUDE,
      });
      byId.set(row.id, created);
      continue;
    }

    const changes = [];
    const sheetClientChanged = (clientName || null) !== (existing.clientName ?? null);
    if ((sheetClient?.id ?? null) !== (existing.clientId ?? null)) {
      changes.push({ field: 'client', before: existing.client?.name ?? null, after: sheetClient?.name ?? null });
    } else if (sheetClientChanged) {
      changes.push({ field: 'client', before: existing.clientName ?? null, after: clientName || null });
    }
    for (const [field, value] of Object.entries(text)) {
      if (field === 'clientName') continue;
      const before = field === 'contentDate' ? dateKey(existing[field]) : existing[field] ?? null;
      const after = field === 'contentDate' ? dateKey(value) : value;
      if ((before ?? null) !== (after ?? null)) changes.push({ field, before, after });
    }
    if (changes.length) {
      const updated = await tx.content.update({
        where: { id: existing.id },
        data: {
          ...text,
          clientId: sheetClient?.id ?? null,
          lastSyncedAt: new Date(),
          history: {
            create: changes.map((c) => ({
              fieldName: historyName(c.field),
              oldValue: truncate(c.before),
              newValue: truncate(`${c.after ?? '—'} (edited in Google Sheets)`),
            })),
          },
        },
        include: MIRROR_INCLUDE,
      });
      if ((sheetClient?.id ?? null) !== (existing.clientId ?? null)) {
        await tx.task.updateMany({ where: { contentId: existing.id }, data: { clientId: sheetClient?.id ?? null } });
      }
      // Nobody in the CRM made this change, so it is recorded as the system.
      await activity.log(tx, {
        userId: null, action: 'CONTENT_SYNCED_FROM_SHEET', entityType: 'content', entityId: existing.id,
        description: truncate(`"${row.topic}" edited directly in Google Sheets: ${changes.map((c) => historyName(c.field)).join(', ')}`),
      });
      byId.set(row.id, updated);
    }
  }

        return byId;
      }, { maxWait: 10000, timeout: 30000 });
    } catch (err) {
      // A concurrent sync may win the unique sheet ID insert. The failed
      // transaction rolls back as a unit, then this retry reads its mirror.
      if (err.code !== 'P2002' || attempt > 0) throw err;
    }
  }
  throw new Error('Content Calendar synchronization did not complete');
}

// ---------------------------------------------------------------------------
// Read
// ---------------------------------------------------------------------------

async function list(query, actor) {
  let rows;
  let spreadsheet;
  try {
    [rows, spreadsheet] = await Promise.all([
      sheet.list({ fresh: query.refresh === true }),
      sheet.ping(),
    ]);
    validateSheetRows(rows, spreadsheet.headers);
    const mirrors = await syncRows(rows, spreadsheet.headers);
    const visibleItems = rows
      .map((row) => ({ row, mirror: mirrors.get(row.id) }))
      .filter(({ mirror }) => mirror && canSee(actor, mirror))
      .map(({ row, mirror }) => toItem(row, mirror));
    return makeListResult(visibleItems, visibleItems, query, actor, {
      sheet: spreadsheet.sheet,
      headers: spreadsheet.headers,
      syncStatus: 'success',
      syncWarning: null,
    });
  } catch (syncError) {
    let mirrors;
    try {
      mirrors = await prisma.content.findMany({ include: MIRROR_INCLUDE, orderBy: { sheetRowId: 'asc' } });
    } catch (databaseError) {
      if (isContentSchemaMismatch(databaseError)) {
        throw ApiError.serviceUnavailable('The Content Calendar database schema is out of date. Apply the pending Content Calendar database migration, then restart the backend.', 'CONTENT_SCHEMA_OUT_OF_SYNC');
      }
      throw ApiError.serviceUnavailable('Google Sheets synchronization failed and saved Content Calendar records could not be loaded.', 'CONTENT_CALENDAR_UNAVAILABLE');
    }
    const visibleItems = mirrors.filter((mirror) => canSee(actor, mirror)).map((mirror) => toItem(null, mirror));
    const invalidSheetData = syncError.code === 'SHEET_DATA_INVALID';
    return makeListResult(visibleItems, visibleItems, query, actor, {
      sheet: 'Content Calendar',
      headers: SHEET_HEADERS,
      syncStatus: 'stale',
      syncWarning: invalidSheetData
        ? `${syncError.message} Showing the last successfully synchronized CRM records.`
        : 'The latest Google Sheets synchronization failed. Showing the last successfully synchronized CRM records.',
    });
  }
}

function makeListResult(allVisibleItems, sourceItems, query, actor, sync) {
  let items = [...sourceItems];
  if (query.month) items = items.filter((item) => item.contentDate && item.contentDate.startsWith(query.month));
  if (query.fromDate) items = items.filter((item) => item.contentDate && item.contentDate.slice(0, 10) >= query.fromDate);
  if (query.toDate) items = items.filter((item) => item.contentDate && item.contentDate.slice(0, 10) <= query.toDate);
  if (query.clientId) items = items.filter((item) => item.client?.id === query.clientId);
  if (query.status) items = items.filter((item) => item.status === query.status);
  if (query.department === 'Unassigned') items = items.filter((item) => !item.department);
  else if (query.department) items = items.filter((item) => item.department === query.department);
  if (query.platform) items = items.filter((item) => (item.platform || '').toLowerCase() === query.platform.toLowerCase());
  if (query.search) {
    const search = query.search.toLowerCase();
    items = items.filter((item) => [item.topic, item.caption, item.clientName, item.client?.name].some((value) => value && value.toLowerCase().includes(search)));
  }
  items.sort((a, b) => (a.contentDate || '9999').localeCompare(b.contentDate || '9999'));

  return {
    items,
    sheet: sync.sheet,
    headers: sync.headers,
    syncStatus: sync.syncStatus,
    syncWarning: sync.syncWarning,
    platforms: [...new Set(allVisibleItems.map((item) => item.platform).filter(Boolean))].sort(),
    clients: [...new Map(allVisibleItems.filter((item) => item.client).map((item) => [item.client.id, item.client])).values()].sort((a, b) => a.name.localeCompare(b.name)),
    canManage: canManageContent(actor),
    canCreate: canCreateContent(actor),
    canDelete: canManageContent(actor),
  };
}

function isContentSchemaMismatch(err) {
  return err?.code === 'P2022' && /content\.client_name/i.test(String(err.meta?.column || ''));
}

async function findMirror(id, actor) {
  const mirror = await prisma.content.findUnique({ where: { sheetRowId: id }, include: MIRROR_INCLUDE });
  // Not visible and not existing look the same, so ids cannot be probed.
  if (!mirror || !canSee(actor, mirror)) throw ApiError.notFound('Content item not found');
  return mirror;
}

async function get(id, actor) {
  // Viewing may use the cached row; updates below always read the sheet itself.
  const row = await sheet.get(id, { allowCached: true }); // 404 / 400 from the script surface as-is
  const spreadsheet = await sheet.ping();
  assertSheetHeaders(spreadsheet.headers);
  const mirror = (await syncRows([row], spreadsheet.headers)).get(row.id);
  if (!canSee(actor, mirror)) throw ApiError.notFound('Content item not found');

  const [history, revisions, communications] = await Promise.all([
    prisma.contentHistory.findMany({
      where: { contentId: mirror.id },
      select: { id: true, fieldName: true, oldValue: true, newValue: true, changedAt: true, changedBy: { select: { id: true, name: true } } },
      orderBy: [{ changedAt: 'desc' }, { id: 'desc' }],
    }),
    prisma.revision.findMany({
      where: { contentId: mirror.id },
      select: {
        revisionNumber: true, kind: true, feedback: true, status: true, createdAt: true, completionDate: true,
        submittedBy: { select: { id: true, name: true } },
        assignedTo: { select: { id: true, name: true } },
      },
      orderBy: { revisionNumber: 'desc' },
    }),
    // Communication history logged against this content item.
    prisma.communication.findMany({
      where: { contentId: mirror.id },
      select: {
        id: true, commType: true, message: true, commDate: true, commTime: true, followUpDate: true,
        addedBy: { select: { id: true, name: true } },
      },
      orderBy: [{ commDate: 'desc' }, { commTime: 'desc' }],
      take: 20,
    }),
  ]);

  return {
    item: toItem(row, mirror),
    history,
    revisions,
    communications: communications.map((c) => ({
      ...c,
      commDate: dateKey(c.commDate),
      commTime: c.commTime ? new Date(c.commTime).toISOString().slice(11, 16) : null,
      followUpDate: dateKey(c.followUpDate),
    })),
    permissions: {
      canEdit: canManageContent(actor, mirror) && !LOCKED_STAGES.includes(mirror.status),
      canDelete: canManageContent(actor, mirror) && mirror.status !== 'published',
      actions: allowedActions(actor, mirror),
    },
  };
}

// ---------------------------------------------------------------------------
// Create / update / delete
// ---------------------------------------------------------------------------

async function create(data, actor) {
  assertCanCreateContent(actor);
  assertSheetHeaders((await sheet.ping()).headers);
  const department = isAdmin(actor) ? data.department : canonicalDepartmentName(actor.department?.name);
  if (!CONTENT_CALENDAR_DEPARTMENTS.includes(department)) throw ApiError.badRequest('Choose an eligible Content Calendar department', 'INVALID_DEPARTMENT');
  if (!isAdmin(actor) && data.department !== department) throw ApiError.forbidden('You can only create content for your own department', 'CONTENT_DEPARTMENT_FORBIDDEN');
  const refs = await resolveRefs(data, actor);
  const sheetClientName = data.clientName !== undefined ? data.clientName : refs.client?.name ?? null;

  // The production (design) deadline is never entered: it is derived from the
  // final deadline when production is assigned.
  const row = await sheet.create({
    contentDate: data.contentDate,
    platform: data.platform,
    topic: data.topic,
    client: sheetClientName,
  }, data.requestId);

  // A retried create may resolve to the same Apps Script row after the first
  // response was lost. Return its mirror instead of creating a duplicate.
  const priorMirror = await prisma.content.findUnique({ where: { sheetRowId: row.id }, include: MIRROR_INCLUDE });
  if (priorMirror) return toItem(row, priorMirror);

  try {
    const mirror = await prisma.$transaction(async (tx) => {
      const created = await tx.content.create({
        data: {
          sheetRowId: row.id,
          ...mirrorTextFromRow(row),
          contentType: data.contentType ?? null,
          caption: data.caption ?? null,
          notes: data.notes ?? null,
          postLink: data.postLink ?? null,
          department,
          clientId: refs.client?.id ?? null,
          assignedToId: refs.owner.id,
          finalDeadline: dateFromKey(data.finalDeadline),
          lastSyncedAt: new Date(),
          history: { create: { fieldName: 'created', newValue: truncate(`Planned${sheetClientName ? ` for ${sheetClientName}` : ''} on ${row.contentDate}`), changedById: actor.id } },
        },
        include: MIRROR_INCLUDE,
      });
      await activity.log(tx, {
        userId: actor.id, action: 'CREATE_CONTENT', entityType: 'content', entityId: created.id,
        description: `Planned "${row.topic}"${sheetClientName ? ` for ${sheetClientName}` : ''}`,
      });
      return created;
    });
    return toItem(row, mirror);
  } catch (err) {
    if (err.code === 'P2002') {
      const existing = await prisma.content.findUnique({ where: { sheetRowId: row.id }, include: MIRROR_INCLUDE });
      if (existing) return toItem(row, existing);
    }
    // Remove the orphaned sheet row so the calendar and the workflow agree.
    await sheet.remove(row.id).catch(() => logInconsistency('create', row.id));
    throw err;
  }
}

async function update(id, data, actor) {
  const mirror = await findMirror(id, actor);
  assertCanManageContent(actor, mirror);
  if (data.department !== undefined && data.department !== null && !CONTENT_CALENDAR_DEPARTMENTS.includes(data.department)) {
    throw ApiError.badRequest('Choose an eligible Content Calendar department', 'INVALID_DEPARTMENT');
  }
  if (!isAdmin(actor) && data.department != null
    && canonicalDepartmentName(data.department) !== canonicalDepartmentName(mirror.department)
    && data.department !== canonicalDepartmentName(actor.department?.name)) {
    throw ApiError.forbidden('You can only manage content for your own department', 'CONTENT_DEPARTMENT_FORBIDDEN');
  }
  if (LOCKED_STAGES.includes(mirror.status)) {
    throw ApiError.conflict(`${STAGE_LABELS[mirror.status]} content cannot be edited`, 'CONTENT_LOCKED');
  }

  const [before, sheetHeaders] = await Promise.all([sheet.get(id), sheet.ping().then((data) => data.headers)]);
  assertSheetHeaders(sheetHeaders);
  const refs = await resolveRefs(data, actor, mirror);
  const finalDeadline = data.finalDeadline !== undefined ? data.finalDeadline : dateKey(mirror.finalDeadline);
  const finalChanged = finalDeadline !== dateKey(mirror.finalDeadline);

  // With production under way, the production deadline follows the final
  // deadline. Validate the new one BEFORE writing to the sheet, so a missing,
  // invalid or past final deadline is refused without touching anything.
  let designDeadline = dateKey(mirror.designDeadline);
  const activeProduction = finalChanged ? await production.findProduction(prisma, mirror.id) : null;
  if (activeProduction && !['completed', 'cancelled'].includes(activeProduction.status)) {
    designDeadline = production.deadlineFor(finalDeadline).productionDeadline;
  }

  const sheetPatch = {};
  for (const f of ['contentDate', 'platform', 'topic']) {
    if (data[f] !== undefined) sheetPatch[f] = data[f];
  }
  if (data.clientName !== undefined) sheetPatch.client = data.clientName;
  else if (data.clientId !== undefined) sheetPatch.client = refs.client?.name ?? null;

  const row = await sheet.update(id, sheetPatch);

  try {
    const updated = await prisma.$transaction(async (tx) => {
      const changes = [];
      for (const f of ['contentDate', 'platform', 'topic']) {
        if (data[f] !== undefined && (before[f] ?? null) !== (row[f] ?? null)) changes.push([historyName(f), before[f], row[f]]);
      }
      if ((data.clientName !== undefined || data.clientId !== undefined)
        && ((before.client ?? null) !== (row.client ?? null) || refs.client?.id !== mirror.clientId)) {
        changes.push(['client', before.client ?? mirror.clientName ?? mirror.client?.name, row.client ?? refs.client?.name]);
      }
      for (const f of ['contentType', 'caption', 'notes', 'postLink']) {
        if (data[f] !== undefined && (mirror[f] ?? null) !== (data[f] ?? null)) changes.push([historyName(f), mirror[f], data[f]]);
      }
      if (data.department !== undefined && data.department !== mirror.department) changes.push(['department', mirror.department, data.department]);
      if (refs.client?.id !== mirror.clientId) changes.push(['client', mirror.client?.name, refs.client?.name]);
      if (refs.owner.id !== mirror.assignedToId) changes.push(['smm_owner', mirror.assignedTo?.name, refs.owner.name]);
      if (finalDeadline !== dateKey(mirror.finalDeadline)) changes.push(['final_deadline', dateKey(mirror.finalDeadline), finalDeadline]);
      if (designDeadline !== dateKey(mirror.designDeadline)) changes.push(['design_deadline', dateKey(mirror.designDeadline), designDeadline]);

      const saved = await tx.content.update({
        where: { id: mirror.id },
        data: {
          ...mirrorTextFromRow(row, sheetHeaders),
          contentType: data.contentType !== undefined ? data.contentType : mirror.contentType,
          caption: data.caption !== undefined ? data.caption : mirror.caption,
          notes: data.notes !== undefined ? data.notes : mirror.notes,
          postLink: data.postLink !== undefined ? data.postLink : mirror.postLink,
          department: data.department !== undefined ? data.department : mirror.department,
          clientId: refs.client?.id ?? null,
          assignedToId: refs.owner.id,
          finalDeadline: dateFromKey(finalDeadline),
          designDeadline: dateFromKey(designDeadline),
          lastSyncedAt: new Date(),
          history: { create: changes.map(([fieldName, o, n]) => ({ fieldName, oldValue: truncate(o), newValue: truncate(n), changedById: actor.id })) },
        },
        include: MIRROR_INCLUDE,
      });

      if (refs.client?.id !== mirror.clientId) {
        await tx.task.updateMany({ where: { contentId: mirror.id }, data: { clientId: refs.client?.id ?? null } });
      }
      if (finalChanged) {
        // Moves the parent's due date and re-derives the production task's
        // deadline and priority (inside this transaction).
        await production.recalculate(tx, { ...saved, contentTopic: row.topic }, finalDeadline, actor);
      }
      if (changes.length) {
        await activity.log(tx, {
          userId: actor.id, action: 'UPDATE_CONTENT', entityType: 'content', entityId: mirror.id,
          description: `Updated "${row.topic}": ${changes.map((c) => c[0]).join(', ')}`,
        });
      }
      return saved;
    });
    return toItem(row, updated);
  } catch (err) {
    await revertSheet(id, before);
    throw err;
  }
}

async function remove(id, actor) {
  const mirror = await findMirror(id, actor);
  assertCanManageContent(actor, mirror);
  assertSheetHeaders((await sheet.ping()).headers);
  if (mirror.status === 'published') {
    throw ApiError.conflict('Published content cannot be deleted — it is part of the client record', 'CONTENT_PUBLISHED');
  }

  try {
    await sheet.remove(id);
  } catch (err) {
    // Already gone from the sheet (deleted by hand): finish the job in the DB.
    if (err.status !== 404) throw err;
  }

  await prisma.$transaction(async (tx) => {
    const tasks = await tx.task.findMany({ where: { contentId: mirror.id, status: { notIn: ['completed', 'cancelled'] } }, select: { id: true, status: true } });
    for (const t of tasks) {
      await tx.task.update({ where: { id: t.id }, data: { status: 'cancelled' } });
      await tx.taskHistory.create({ data: { taskId: t.id, changedById: actor.id, fieldName: 'status', oldValue: t.status, newValue: 'cancelled' } });
    }
    await tx.content.delete({ where: { id: mirror.id } }); // history + revisions cascade
    await activity.log(tx, {
      userId: actor.id, action: 'DELETE_CONTENT', entityType: 'content', entityId: mirror.id,
      description: `Deleted "${mirror.contentTopic}"`,
    });
  });

  return { deleted: true };
}

// ---------------------------------------------------------------------------
// Workflow
// ---------------------------------------------------------------------------

async function runAction(id, action, payload, actor) {
  const def = ACTIONS[action];
  if (!def) throw ApiError.notFound(`Unknown workflow action "${action}"`);

  const mirror = await findMirror(id, actor);
  const roles = rolesFor(actor, mirror);
  if (!def.who.some((r) => roles.includes(r))) {
    throw ApiError.forbidden('You are not allowed to perform this step', 'ACTION_NOT_PERMITTED');
  }
  if (!def.from.includes(mirror.status)) {
    throw ApiError.conflict(
      `Cannot ${action.replace(/_/g, ' ')} while the content is "${STAGE_LABELS[mirror.status]}"`,
      'INVALID_TRANSITION'
    );
  }

  const plan = await planAction(action, payload, mirror, actor);
  const next = { ...mirror, ...plan.mirror };
  if (plan.designer) next.designer = plan.designer;

  const [before] = await Promise.all([sheet.get(id), sheet.ping().then((data) => assertSheetHeaders(data.headers))]);
  await sheet.update(id, { ...sheetWorkflowFields(next), ...(plan.sheet || {}) });

  try {
    await prisma.$transaction(async (tx) => {
      await tx.content.update({ where: { id: mirror.id }, data: { ...plan.mirror, lastSyncedAt: new Date() } });

      const history = [];
      if (next.status !== mirror.status) history.push(['status', STAGE_LABELS[mirror.status], STAGE_LABELS[next.status]]);
      if (next.approvalStatus !== mirror.approvalStatus) history.push(['approval_status', APPROVAL_LABELS[mirror.approvalStatus], APPROVAL_LABELS[next.approvalStatus]]);
      history.push(...(plan.history || []));
      if (history.length) {
        await tx.contentHistory.createMany({
          data: history.map(([fieldName, o, n]) => ({ contentId: mirror.id, fieldName, oldValue: truncate(o), newValue: truncate(n), changedById: actor.id })),
        });
      }

      if (plan.closeRevisions) {
        await tx.revision.updateMany({
          where: { contentId: mirror.id, kind: plan.closeRevisions, status: { not: 'completed' } },
          data: { status: 'completed', completionDate: new Date() },
        });
      }
      if (plan.revision) {
        await tx.revision.create({ data: { contentId: mirror.id, ...plan.revision, submittedById: actor.id } });
      }
      if (plan.task) await plan.task(tx);

      if (plan.notify) {
        // Designer notifications link to their production task when there is one.
        const productionTask = await production.findProduction(tx, mirror.id);
        await notifications.notify(
          tx,
          plan.notify({ productionTaskId: productionTask?.id ?? null }),
          { actorId: actor.id }
        );
      }

      await activity.log(tx, {
        userId: actor.id, action: `CONTENT_${action.toUpperCase()}`, entityType: 'content', entityId: mirror.id,
        description: truncate(`"${mirror.contentTopic}": ${STAGE_LABELS[mirror.status]} → ${STAGE_LABELS[next.status]}`),
      });
      await activity.logMany(tx, decisionEntries(action, payload, mirror, next, actor));
    });
  } catch (err) {
    await revertSheet(id, before);
    throw err;
  }

  return get(id, actor);
}

/**
 * Feedback, revision and approval get their own audit actions on top of the
 * stage change, so "every revision requested this month" is one filter.
 */
function decisionEntries(action, p, before, after, actor) {
  const entry = (a, description) => ({ userId: actor.id, action: a, entityType: 'content', entityId: before.id, description: truncate(description) });
  const topic = `"${before.contentTopic}"`;
  const client = before.client?.name ? ` (${before.client.name})` : '';

  if (action === 'record_plan_feedback' || action === 'record_final_feedback') {
    const stage = action === 'record_plan_feedback' ? 'plan' : 'final creative';
    const entries = [entry('CLIENT_FEEDBACK_RECORDED', `Client feedback on ${stage} of ${topic}${client}: ${p.decision === 'approved' ? 'approved' : 'changes requested'}${p.feedback ? ` — ${p.feedback}` : ''}`)];
    if (p.decision === 'approved') {
      entries.push(entry('APPROVAL_RECORDED', `Client approved the ${stage} of ${topic}${client}`));
    } else {
      entries.push(entry('REVISION_REQUESTED', `Client revision ${after.revisionCount} (${stage}) for ${topic}${client}: ${p.feedback}`));
    }
    return entries;
  }
  if (action === 'smm_review') {
    return p.decision === 'approved'
      ? [entry('APPROVAL_RECORDED', `SMM approved production of ${topic}${client}`)]
      : [entry('REVISION_REQUESTED', `SMM requested changes (internal) to ${topic}${client}: ${p.feedback}`)];
  }
  return [];
}

/** Computes the DB/sheet changes for one action without writing anything. */
async function planAction(action, p, m, actor) {
  const feedbackRequired = (decision) => {
    if (decision === 'changes_requested' && !p.feedback) {
      throw ApiError.badRequest('Feedback is required when changes are requested', 'FEEDBACK_REQUIRED');
    }
  };

  // Notification helpers. `owner` = SMM owner, `designer` = production assignee.
  // Designer notices link to the production task when one exists.
  const topic = `"${m.contentTopic}"${m.client?.name ? ` for ${m.client.name}` : ''}`;
  const toOwner = (type, title, message) => ({ userId: m.assignedToId, type, title, message, contentId: m.id });
  const toDesigner = (type, title, message) => ({ taskId, contentId }) => ({ userId: m.designerId, type, title, message, taskId, contentId: m.id });
  const notices = (...entries) => (ctx) => entries.map((e) => (typeof e === 'function' ? e({ taskId: ctx.productionTaskId }) : e));

  switch (action) {
    case 'submit_plan': {
      if (!m.contentTopic || !m.contentDate) {
        throw ApiError.badRequest('A topic and content date are required before sending the plan to the client', 'PLAN_INCOMPLETE');
      }
      return {
        mirror: { status: 'plan_review', approvalStatus: 'pending' },
        history: p.note ? [['note', null, p.note]] : [],
        closeRevisions: 'plan',
      };
    }

    case 'record_plan_feedback': {
      feedbackRequired(p.decision);
      if (p.decision === 'approved') {
        return {
          mirror: { status: 'plan_approved', approvalStatus: 'approved', feedback: p.feedback || null },
          history: [['client_feedback', null, p.feedback || 'Plan approved by client']],
          notify: notices(toOwner('approval_update', `Client approved the plan: ${m.contentTopic}`, `The client approved the content plan for ${topic}. Production can be assigned.`)),
        };
      }
      const number = await nextRevisionNumber(m.id);
      return {
        mirror: { status: 'plan_changes_requested', approvalStatus: 'changes_requested', feedback: p.feedback, revisionCount: m.revisionCount + 1 },
        history: [['client_feedback', null, p.feedback], ['revision_count', m.revisionCount, m.revisionCount + 1]],
        revision: { revisionNumber: number, kind: 'plan', feedback: p.feedback, assignedToId: m.assignedToId },
        notify: notices(toOwner('revision_request', `Client requested plan changes: ${m.contentTopic}`, `Revision ${number} for ${topic}: ${p.feedback}`)),
      };
    }

    case 'assign_production': {
      const assignee = await prisma.user.findUnique({
        where: { id: p.designerId },
        select: { id: true, name: true, status: true, departmentId: true, department: { select: { name: true } } },
      });
      if (!assignee) throw ApiError.badRequest('Selected designer does not exist', 'INVALID_DESIGNER');
      if (assignee.status !== 'active') throw ApiError.badRequest(`${assignee.name} is inactive`, 'INACTIVE_DESIGNER');
      if (actor.role?.name === 'department_manager' && assignee.departmentId !== actor.department?.id) {
        throw ApiError.forbidden('You can assign content only to employees in your department', 'DEPARTMENT_SCOPE');
      }
      production.assertProductionStaff(assignee);

      // Production deadline = final deadline − 2 days, with the documented
      // off-day / compressed-window rules. Missing, invalid or past final
      // deadlines are refused here, before anything is written.
      const deadline = production.deadlineFor(dateKey(m.finalDeadline));

      const first = m.status === 'plan_approved';
      const history = [];
      if (assignee.id !== m.designerId) history.push(['designer', m.designer?.name, `${assignee.name} (${assignee.department.name})`]);
      if (deadline.productionDeadline !== dateKey(m.designDeadline)) {
        history.push(['design_deadline', dateKey(m.designDeadline), deadline.productionDeadline]);
      }
      deadline.notes.forEach((n) => history.push(['note', null, n]));

      return {
        mirror: { status: first ? 'in_production' : m.status, designerId: assignee.id, designDeadline: dateFromKey(deadline.productionDeadline) },
        designer: { id: assignee.id, name: assignee.name },
        history,
        deadline,
        task: (tx) => production.assign(tx, m, { assignee, deadline, actor }),
      };
    }

    case 'submit_production': {
      return {
        mirror: { status: 'smm_review' },
        history: [['production_submitted', null, p.note || 'Production submitted for SMM review']],
        closeRevisions: 'final',
        task: (tx) => production.setProductionStatus(tx, m.id, 'pending_approval', actor),
        notify: notices(toOwner('approval_update', `Ready for SMM review: ${m.contentTopic}`, `${actor.name} submitted production for ${topic}${p.note ? ` — ${p.note}` : ''}.`)),
      };
    }

    case 'smm_review': {
      feedbackRequired(p.decision);
      if (p.decision === 'approved') {
        return {
          mirror: { status: 'final_review', approvalStatus: 'pending' },
          history: [['smm_review', null, p.feedback || 'Approved by SMM; sent to client']],
          notify: notices(toDesigner('approval_update', `SMM approved your work: ${m.contentTopic}`, `Your production for ${topic} passed SMM review and was sent to the client.`)),
        };
      }
      // Internal rework — not a client revision, so no revision record.
      return {
        mirror: { status: 'in_production' },
        history: [['smm_review', null, `Changes requested by SMM: ${p.feedback}`]],
        task: (tx) => production.setProductionStatus(tx, m.id, 'in_progress', actor),
        notify: notices(toDesigner('revision_request', `SMM requested changes: ${m.contentTopic}`, `${actor.name} asked for changes to ${topic}: ${p.feedback}`)),
      };
    }

    case 'record_final_feedback': {
      feedbackRequired(p.decision);
      if (p.decision === 'approved') {
        return {
          mirror: { status: 'approved', approvalStatus: 'approved', feedback: p.feedback || null },
          history: [['client_feedback', null, p.feedback || 'Final creative approved by client']],
          task: (tx) => production.setProductionStatus(tx, m.id, 'completed', actor),
          notify: notices(
            toDesigner('approval_update', `Client approved: ${m.contentTopic}`, `The client approved the final creative for ${topic}. Your production task is complete.`),
            toOwner('approval_update', `Client approved the final: ${m.contentTopic}`, `${topic} is approved and ready to publish.`)
          ),
        };
      }
      const number = await nextRevisionNumber(m.id);
      return {
        mirror: { status: 'revision_requested', approvalStatus: 'changes_requested', feedback: p.feedback, revisionCount: m.revisionCount + 1 },
        history: [['client_feedback', null, p.feedback], ['revision_count', m.revisionCount, m.revisionCount + 1]],
        revision: { revisionNumber: number, kind: 'final', feedback: p.feedback, assignedToId: m.designerId },
        task: (tx) => production.setProductionStatus(tx, m.id, 'revision_required', actor),
        notify: notices(
          toDesigner('revision_request', `Client requested a revision: ${m.contentTopic}`, `Revision ${number} for ${topic}: ${p.feedback}`),
          toOwner('approval_update', `Client requested a revision: ${m.contentTopic}`, `Revision ${number} for ${topic} has been sent back to production.`)
        ),
      };
    }

    case 'publish': {
      const publishedDate = p.publishedDate || businessDateKey();
      return {
        mirror: { status: 'published', publishedDate: dateFromKey(publishedDate), postLink: p.postLink ?? m.postLink },
        sheet: { postLink: p.postLink ?? m.postLink ?? null },
        task: (tx) => production.setParentStatus(tx, m.id, 'completed', actor),
        notify: notices(
          toDesigner('approval_update', `Published: ${m.contentTopic}`, `${topic} was published on ${publishedDate}.`),
          toOwner('approval_update', `Published: ${m.contentTopic}`, `${topic} was published on ${publishedDate}.`)
        ),
        history: [['published_date', null, publishedDate], ...(p.postLink ? [['post_link', m.postLink, p.postLink]] : [])],
      };
    }

    case 'cancel': {
      return {
        mirror: { status: 'cancelled' },
        history: [['cancelled', null, p.reason || 'Cancelled']],
        closeRevisions: null,
        task: async (tx) => {
          await production.setProductionStatus(tx, m.id, 'cancelled', actor);
          await production.setParentStatus(tx, m.id, 'cancelled', actor);
        },
      };
    }

    default:
      throw ApiError.notFound(`Unknown workflow action "${action}"`);
  }
}

// ---------------------------------------------------------------------------
// Production task
// ---------------------------------------------------------------------------

// Production tasks: see services/production.service.js.

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function resolveRefs(data, actor, mirror = null) {
  let clientId = data.clientId !== undefined ? data.clientId : mirror?.clientId;
  const ownerId = data.smmOwnerId ?? mirror?.assignedToId ?? actor.id;

  let client;
  if (data.clientName !== undefined) {
    const clientName = String(data.clientName ?? '').trim();
    client = clientName
      ? await prisma.client.findFirst({ where: { name: clientName }, select: { id: true, name: true } })
      : null;
    clientId = client?.id ?? null;
  } else {
    client = clientId ? await prisma.client.findUnique({ where: { id: clientId }, select: { id: true, name: true } }) : null;
  }
  if (clientId && !client) throw ApiError.badRequest('Selected client does not exist', 'INVALID_CLIENT');

  const owner = await prisma.user.findUnique({ where: { id: ownerId }, select: { id: true, name: true, status: true } });
  if (!owner) throw ApiError.badRequest('Selected SMM owner does not exist', 'INVALID_OWNER');
  if (owner.status !== 'active' && ownerId !== mirror?.assignedToId) {
    throw ApiError.badRequest(`${owner.name} is inactive`, 'INACTIVE_OWNER');
  }
  return { client, owner: { id: owner.id, name: owner.name } };
}

async function nextRevisionNumber(contentId) {
  const last = await prisma.revision.findFirst({ where: { contentId }, orderBy: { revisionNumber: 'desc' }, select: { revisionNumber: true } });
  return (last?.revisionNumber || 0) + 1;
}

async function revertSheet(id, before) {
  const restore = {};
  for (const f of [...TEXT_FIELDS, 'client', 'status', 'approvalStatus', 'clientFeedback', 'smmOwner', 'designer', 'designDeadline', 'finalDeadline', 'publishedDate', 'revisionCount']) {
    restore[f] = before[f] ?? null;
  }
  await sheet.update(id, restore).catch(() => logInconsistency('revert', id));
}

function logInconsistency(step, id) {
  // eslint-disable-next-line no-console
  console.error(`[content] sheet and database may disagree for sheet row ${id} after a failed ${step}; the next read re-syncs planning fields.`);
}

const HISTORY_NAMES = { contentDate: 'content_date', contentType: 'content_type', postLink: 'post_link' };
const historyName = (f) => HISTORY_NAMES[f] || f;

function truncate(v) {
  if (v === null || v === undefined) return null;
  const s = String(v);
  return s.length > 255 ? `${s.slice(0, 252)}...` : s;
}

function pick(obj, keys) {
  return Object.fromEntries(keys.filter((k) => obj[k] !== undefined).map((k) => [k, obj[k]]));
}

/**
 * Dropdown data for the content forms. Content managers plan for every client
 * and assign any active employee, which the general client/user option
 * endpoints (scoped or admin-only) do not provide to an SMM employee.
 */
async function options(actor) {
  if (!isAdmin(actor) && !CONTENT_CALENDAR_DEPARTMENTS.includes(canonicalDepartmentName(actor.department?.name))) {
    throw ApiError.forbidden('Content options are unavailable to your department', 'CONTENT_DEPARTMENT_FORBIDDEN');
  }
  if (!isAdmin(actor) && !canManageContent(actor)) return { clients: [], people: [] };
  const [clients, people] = await Promise.all([
    prisma.client.findMany({
      where: { status: { in: ['active', 'on_hold'] } },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    }),
    prisma.user.findMany({
      where: { status: 'active' },
      select: { id: true, name: true, department: { select: { name: true } } },
      orderBy: { name: 'asc' },
    }),
  ]);
  return {
    clients,
    people: people.map((u) => ({
      id: u.id,
      name: u.name,
      department: u.department?.name ?? null,
      // Only these can be assigned production (graphic design, video/reel editing).
      productionStaff: production.isProductionStaff(u),
    })),
  };
}

/** Shows what the production deadline would be, using the same rules as assignment. */
function productionPreview(finalDeadline, actor) {
  if (!isAdmin(actor) && !canManageContent(actor)) throw ApiError.forbidden('You cannot assign production for this content', 'CONTENT_EDIT_FORBIDDEN');
  return production.deadlineFor(finalDeadline);
}

module.exports = { list, get, create, update, remove, runAction, options, productionPreview, isManager, canManageContent, canCreateContent, canSee, ACTIONS, STAGE_LABELS, APPROVAL_LABELS, CONTENT_DEPARTMENTS };
