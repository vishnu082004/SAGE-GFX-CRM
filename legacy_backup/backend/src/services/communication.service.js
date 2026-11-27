const { prisma } = require('../config/database');
const ApiError = require('../utils/ApiError');
const activity = require('./activity.service');
const content = require('./content.service');
const { isAdmin } = require('../utils/access');
const { parsePaging, buildPagination } = require('../utils/pagination');
const { clientScope, projectScope, withScope } = require('../utils/scopes');
const { businessDateKey } = require('./attendance.service');

/**
 * Communication history: what was said to or by a client, logged by staff
 * (clients never log in).
 *
 * ACCESS
 *   View    admin: all. Employee: records for clients their work connects them
 *           to (the same client scope as the Clients module).
 *   Create  anyone, for a client they can see. A linked project must be one
 *           they can see; linked content must be content they can see.
 *   Edit    admin, or the employee who logged the record (still within scope).
 *   Out-of-scope records and references answer 404, so ids cannot be probed.
 *
 * CONTENT REFERENCES
 *   Content is identified by the same id the Content Calendar API uses (the
 *   Google Sheet row ID), resolved here to the internal content row. The
 *   internal row id is never exposed.
 */

const SELECT = {
  id: true,
  commType: true,
  message: true,
  commDate: true,
  commTime: true,
  followUpDate: true,
  notes: true,
  createdAt: true,
  updatedAt: true,
  client: { select: { id: true, name: true, clientCode: true } },
  project: { select: { id: true, name: true, projectCode: true } },
  content: { select: { sheetRowId: true, contentTopic: true, platform: true, contentDate: true } },
  addedBy: { select: { id: true, name: true } },
};

const dateKey = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);
const dateFromKey = (k) => (k ? new Date(`${k}T00:00:00.000Z`) : null);
const timeFromKey = (t) => (t ? new Date(`1970-01-01T${t}:00.000Z`) : null);

function shape(row, actor) {
  const { content: c, commDate, commTime, followUpDate, ...rest } = row;
  const todayKey = businessDateKey();
  const follow = dateKey(followUpDate);
  return {
    ...rest,
    commDate: dateKey(commDate),
    commTime: commTime ? new Date(commTime).toISOString().slice(11, 16) : null,
    followUpDate: follow,
    followUpDue: Boolean(follow && follow <= todayKey),
    // `id` here is the Content Calendar id: for linking only, never displayed.
    content: c ? { id: c.sheetRowId, topic: c.contentTopic, platform: c.platform, contentDate: dateKey(c.contentDate) } : null,
    canEdit: canEdit(row, actor),
  };
}

function canEdit(row, actor) {
  return isAdmin(actor) || row.addedBy?.id === actor.id;
}

// ---------------------------------------------------------------------------
// Read
// ---------------------------------------------------------------------------

async function list(query, actor) {
  const paging = parsePaging(query, 20);
  const where = withScope(visibleWhere(actor), await buildFilter(query, actor));

  const [total, rows] = await prisma.$transaction([
    prisma.communication.count({ where }),
    prisma.communication.findMany({
      where,
      select: SELECT,
      orderBy: query.sortDir === 'asc'
        ? [{ commDate: 'asc' }, { commTime: 'asc' }, { id: 'asc' }]
        : [{ commDate: 'desc' }, { commTime: 'desc' }, { id: 'desc' }],
      skip: paging.skip,
      take: paging.take,
    }),
  ]);

  return { communications: rows.map((r) => shape(r, actor)), pagination: buildPagination(paging, total, rows.length) };
}

/** Employees see communications for clients inside their client scope. */
function visibleWhere(actor) {
  if (isAdmin(actor)) return {};
  return { client: clientScope(actor) };
}

async function buildFilter(q, actor) {
  const where = {};
  if (q.search) {
    where.OR = [
      { message: { contains: q.search } },
      { notes: { contains: q.search } },
      { client: { name: { contains: q.search } } },
      { project: { name: { contains: q.search } } },
      { content: { contentTopic: { contains: q.search } } },
    ];
  }
  if (q.type) where.commType = q.type;
  if (q.clientId) where.clientId = q.clientId;
  if (q.projectId) where.projectId = q.projectId;
  if (q.addedById) where.addedById = q.addedById;
  if (q.contentId) {
    const mirror = await prisma.content.findUnique({ where: { sheetRowId: q.contentId }, select: { id: true } });
    where.contentId = mirror ? mirror.id : -1;
  }
  if (q.from || q.to) {
    where.commDate = {};
    if (q.from) where.commDate.gte = dateFromKey(q.from);
    if (q.to) where.commDate.lte = dateFromKey(q.to);
  }
  if (q.followUp === 'due') {
    where.followUpDate = { not: null, lte: dateFromKey(businessDateKey()) };
  } else if (q.followUp === 'upcoming') {
    where.followUpDate = { gt: dateFromKey(businessDateKey()) };
  } else if (q.followUp === 'any') {
    where.followUpDate = { not: null };
  }
  return where;
}

async function findVisible(id, actor) {
  const row = await prisma.communication.findFirst({
    where: withScope(visibleWhere(actor), { id }),
    select: SELECT,
  });
  if (!row) throw ApiError.notFound('Communication not found');
  return row;
}

async function getById(id, actor) {
  return shape(await findVisible(id, actor), actor);
}

// ---------------------------------------------------------------------------
// Write
// ---------------------------------------------------------------------------

/**
 * Validates client / project / content references for this actor and returns
 * the internal ids to store.
 */
async function resolveRefs({ clientId, projectId, contentId }, actor) {
  const client = await prisma.client.findFirst({
    where: withScope(clientScope(actor), { id: clientId }),
    select: { id: true, name: true },
  });
  if (!client) throw ApiError.notFound('Client not found');

  let project = null;
  if (projectId) {
    project = await prisma.project.findFirst({
      where: withScope(projectScope(actor), { id: projectId }),
      select: { id: true, clientId: true, name: true },
    });
    if (!project) throw ApiError.badRequest('Selected project was not found', 'INVALID_PROJECT');
    if (project.clientId !== client.id) {
      throw ApiError.badRequest('The selected project belongs to a different client', 'PROJECT_CLIENT_MISMATCH');
    }
  }

  let contentRowId = null;
  if (contentId) {
    const mirror = await prisma.content.findUnique({
      where: { sheetRowId: contentId },
      select: { id: true, clientId: true, assignedToId: true, designerId: true },
    });
    if (!mirror || !content.canSee(actor, mirror)) {
      throw ApiError.badRequest('Selected content was not found', 'INVALID_CONTENT');
    }
    if (mirror.clientId !== client.id) {
      throw ApiError.badRequest('The selected content belongs to a different client', 'CONTENT_CLIENT_MISMATCH');
    }
    contentRowId = mirror.id;
  }

  return { client, project, contentRowId };
}

function assertDates(commDate, followUpDate) {
  if (followUpDate && commDate && followUpDate < commDate) {
    throw ApiError.badRequest('The follow-up date cannot be before the communication date', 'INVALID_FOLLOW_UP');
  }
}

async function create(data, actor) {
  const refs = await resolveRefs(data, actor);
  assertDates(data.commDate, data.followUpDate);

  return prisma.$transaction(async (tx) => {
    const row = await tx.communication.create({
      data: {
        clientId: refs.client.id,
        projectId: refs.project?.id ?? null,
        contentId: refs.contentRowId,
        commType: data.commType,
        message: data.message ?? null,
        notes: data.notes ?? null,
        commDate: dateFromKey(data.commDate),
        commTime: timeFromKey(data.commTime),
        followUpDate: dateFromKey(data.followUpDate),
        addedById: actor.id,
      },
      select: SELECT,
    });
    await activity.log(tx, {
      userId: actor.id, action: 'CREATE_COMMUNICATION', entityType: 'communication', entityId: row.id,
      description: `Logged ${data.commType} with ${refs.client.name}`,
    });
    return shape(row, actor);
  });
}

async function update(id, data, actor) {
  const existing = await findVisible(id, actor);
  if (!canEdit(existing, actor)) {
    throw ApiError.forbidden('Only the person who logged this communication, or an admin, can edit it', 'NOT_AUTHOR');
  }

  // References are re-validated as a set, since changing the client can
  // invalidate the project or content that stay the same.
  const merged = {
    clientId: data.clientId ?? existing.client.id,
    projectId: data.projectId !== undefined ? data.projectId : existing.project?.id ?? null,
    contentId: data.contentId !== undefined ? data.contentId : existing.content?.sheetRowId ?? null,
  };
  const refs = await resolveRefs(merged, actor);

  const commDate = data.commDate ?? dateKey(existing.commDate);
  const followUpDate = data.followUpDate !== undefined ? data.followUpDate : dateKey(existing.followUpDate);
  assertDates(commDate, followUpDate);

  const patch = {
    clientId: refs.client.id,
    projectId: refs.project?.id ?? null,
    contentId: refs.contentRowId,
  };
  if (data.commType !== undefined) patch.commType = data.commType;
  if (data.message !== undefined) patch.message = data.message;
  if (data.notes !== undefined) patch.notes = data.notes;
  if (data.commDate !== undefined) patch.commDate = dateFromKey(data.commDate);
  if (data.commTime !== undefined) patch.commTime = timeFromKey(data.commTime);
  if (data.followUpDate !== undefined) patch.followUpDate = dateFromKey(data.followUpDate);

  return prisma.$transaction(async (tx) => {
    const row = await tx.communication.update({ where: { id }, data: patch, select: SELECT });
    await activity.log(tx, {
      userId: actor.id, action: 'UPDATE_COMMUNICATION', entityType: 'communication', entityId: id,
      description: `Updated ${row.commType} record for ${row.client.name}`,
    });
    return shape(row, actor);
  });
}

module.exports = { list, getById, create, update };
