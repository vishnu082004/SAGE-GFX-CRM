const { prisma } = require('../config/database');
const { isAdmin } = require('../utils/access');
const { clientScope, projectScope, taskScope, withScope } = require('../utils/scopes');
const content = require('./content.service');

/**
 * Global search: a few matches per module for the header search box.
 *
 * Every group reuses the module's own visibility rule (the same scopes the
 * list endpoints use), so search can never reveal a record the list would not.
 * Employees are admin-only, like the Employees page. Content results carry no
 * id at all: the calendar is opened by month and topic, so the hidden sheet ID
 * is never sent to the browser from here.
 *
 * Each group fetches limit + 1 rows only to know whether "more" exists; the
 * full, paginated result is one click away on the module's own list page.
 */

const rank = (q, ...fields) => {
  const s = q.toLowerCase();
  const values = fields.filter(Boolean).map((v) => String(v).toLowerCase());
  if (values.some((v) => v === s)) return 0;
  if (values.some((v) => v.startsWith(s))) return 1;
  return 2;
};

function finish(rows, limit, q, fieldsOf) {
  const hasMore = rows.length > limit;
  const items = rows
    .slice(0, limit)
    .map((row, i) => ({ row, i, r: rank(q, ...fieldsOf(row)) }))
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .map(({ row }) => row);
  return { items, hasMore };
}

async function clients(q, limit, actor) {
  const rows = await prisma.client.findMany({
    where: withScope(clientScope(actor), {
      OR: [{ name: { contains: q } }, { clientCode: { contains: q } }, { contactPerson: { contains: q } }, { email: { contains: q } }, { phone: { contains: q } }],
    }),
    select: { id: true, name: true, clientCode: true, contactPerson: true, status: true },
    orderBy: { name: 'asc' },
    take: limit + 1,
  });
  return finish(rows, limit, q, (c) => [c.name, c.clientCode]);
}

async function projects(q, limit, actor) {
  const rows = await prisma.project.findMany({
    where: withScope(projectScope(actor), {
      OR: [{ name: { contains: q } }, { projectCode: { contains: q } }, { client: { name: { contains: q } } }],
    }),
    select: { id: true, name: true, projectCode: true, status: true, client: { select: { name: true } } },
    orderBy: { updatedAt: 'desc' },
    take: limit + 1,
  });
  return finish(rows, limit, q, (p) => [p.name, p.projectCode]);
}

async function tasks(q, limit, actor) {
  const rows = await prisma.task.findMany({
    where: withScope(taskScope(actor), {
      OR: [{ title: { contains: q } }, { taskCode: { contains: q } }, { description: { contains: q } }],
    }),
    select: {
      id: true, title: true, taskCode: true, status: true, priority: true, dueDate: true,
      assignee: { select: { name: true } }, client: { select: { name: true } },
    },
    orderBy: { updatedAt: 'desc' },
    take: limit + 1,
  });
  return finish(rows, limit, q, (t) => [t.title, t.taskCode]);
}

async function employees(q, limit) {
  const rows = await prisma.user.findMany({
    where: {
      OR: [{ name: { contains: q } }, { username: { contains: q } }, { email: { contains: q } }, { employeeCode: { contains: q } }, { designation: { contains: q } }],
    },
    // Never the password hash: only what the result row shows.
    select: { id: true, name: true, employeeCode: true, designation: true, status: true, department: { select: { name: true } } },
    orderBy: { name: 'asc' },
    take: limit + 1,
  });
  return finish(rows, limit, q, (u) => [u.name, u.employeeCode]);
}

async function contentItems(q, limit, actor) {
  const scope = content.isManager(actor) ? {} : { OR: [{ designerId: actor.id }, { assignedToId: actor.id }] };
  const rows = await prisma.content.findMany({
    where: withScope(scope, {
      OR: [{ contentTopic: { contains: q } }, { caption: { contains: q } }, { client: { name: { contains: q } } }],
    }),
    select: { contentTopic: true, contentDate: true, platform: true, status: true, client: { select: { name: true } } },
    orderBy: [{ contentDate: 'desc' }],
    take: limit + 1,
  });
  const shaped = rows.map((c) => ({
    topic: c.contentTopic,
    contentDate: c.contentDate ? c.contentDate.toISOString().slice(0, 10) : null,
    platform: c.platform,
    status: c.status,
    client: c.client,
  }));
  return finish(shaped, limit, q, (c) => [c.topic]);
}

async function communications(q, limit, actor) {
  const scope = isAdmin(actor) ? {} : { client: clientScope(actor) };
  const rows = await prisma.communication.findMany({
    where: withScope(scope, {
      OR: [
        { message: { contains: q } }, { notes: { contains: q } },
        { client: { name: { contains: q } } }, { project: { name: { contains: q } } },
      ],
    }),
    select: { id: true, commType: true, commDate: true, message: true, client: { select: { id: true, name: true } } },
    orderBy: [{ commDate: 'desc' }, { id: 'desc' }],
    take: limit + 1,
  });
  const shaped = rows.map((c) => ({
    ...c,
    commDate: c.commDate ? c.commDate.toISOString().slice(0, 10) : null,
    message: c.message && c.message.length > 140 ? `${c.message.slice(0, 140)}…` : c.message,
  }));
  return { items: shaped.slice(0, limit), hasMore: shaped.length > limit };
}

const GROUPS = ['clients', 'projects', 'tasks', 'employees', 'content', 'communications'];

async function search({ q, limit = 5, types }, actor) {
  const wanted = new Set(types && types.length ? types : GROUPS);
  if (!isAdmin(actor)) wanted.delete('employees');

  const run = {
    clients: () => clients(q, limit, actor),
    projects: () => projects(q, limit, actor),
    tasks: () => tasks(q, limit, actor),
    employees: () => employees(q, limit),
    content: () => contentItems(q, limit, actor),
    communications: () => communications(q, limit, actor),
  };

  const names = GROUPS.filter((g) => wanted.has(g));
  const results = await Promise.all(names.map((g) => run[g]()));
  return { query: q, groups: Object.fromEntries(names.map((g, i) => [g, results[i]])) };
}

module.exports = { search, GROUPS };
