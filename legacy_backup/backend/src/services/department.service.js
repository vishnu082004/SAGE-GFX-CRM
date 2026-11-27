const { prisma } = require('../config/database');
const ApiError = require('../utils/ApiError');
const activity = require('./activity.service');
const { DEPARTMENTS, canonicalDepartmentName } = require('../constants/departments');

const DEPARTMENT_SELECT = {
  id: true,
  name: true,
  description: true,
  createdAt: true,
  updatedAt: true,
  // Employee count drives the admin list and the "can this be renamed safely"
  // context, and is cheap enough to always include.
  _count: { select: { users: true, projects: true, services: true } },
};

function shape(department) {
  if (!department) return department;
  const { _count, ...rest } = department;
  return {
    ...rest,
    name: canonicalDepartmentName(rest.name) || rest.name,
    employeeCount: _count.users,
    projectCount: _count.projects,
    serviceCount: _count.services,
  };
}

async function list({ search } = {}) {
  // Keep legacy rows in the database so existing foreign-key associations are
  // preserved, while exposing only the supported department configuration.
  const where = { name: { in: DEPARTMENTS } };
  if (search) where.name = { in: DEPARTMENTS, contains: search };

  const departments = await prisma.department.findMany({
    where,
    select: DEPARTMENT_SELECT,
    orderBy: { name: 'asc' },
  });

  return departments.map(shape).sort((a, b) => DEPARTMENTS.indexOf(a.name) - DEPARTMENTS.indexOf(b.name));
}

async function getById(id) {
  const department = await prisma.department.findUnique({
    where: { id },
    select: DEPARTMENT_SELECT,
  });

  if (!department) throw ApiError.notFound('Department not found');
  return shape(department);
}

async function create(data, actor) {
  assertSupportedName(data.name);
  await assertNameAvailable(data.name);

  const department = await prisma.$transaction(async (tx) => {
    const created = await tx.department.create({
      data: { name: data.name, description: data.description ?? null },
      select: DEPARTMENT_SELECT,
    });
    await activity.log(tx, {
      userId: actor?.id, action: 'DEPARTMENT_CREATED', entityType: 'department', entityId: created.id,
      description: `Created department "${created.name}"`,
    });
    return created;
  });

  return shape(department);
}

async function update(id, data, actor) {
  const before = await getById(id);
  if (data.name) {
    assertSupportedName(data.name);
    if (data.name !== before.name) {
      throw ApiError.badRequest('Official department names cannot be changed', 'INVALID_DEPARTMENT');
    }
    await assertNameAvailable(data.name, id);
  }

  const department = await prisma.$transaction(async (tx) => {
    const updated = await tx.department.update({
      where: { id },
      data: {
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.description !== undefined ? { description: data.description } : {}),
      },
      select: DEPARTMENT_SELECT,
    });
    const changes = [];
    if (before.name !== updated.name) changes.push(`name: ${before.name} → ${updated.name}`);
    if ((before.description ?? null) !== (updated.description ?? null)) changes.push('description');
    if (changes.length) {
      await activity.log(tx, {
        userId: actor?.id, action: 'DEPARTMENT_UPDATED', entityType: 'department', entityId: id,
        description: `Updated department "${updated.name}": ${changes.join(', ')}`,
      });
    }
    return updated;
  });

  return shape(department);
}

function assertSupportedName(name) {
  if (!DEPARTMENTS.includes(name)) {
    throw ApiError.badRequest(`Department must be one of: ${DEPARTMENTS.join(', ')}`, 'INVALID_DEPARTMENT');
  }
}

/**
 * Checked in the service (rather than relying on the unique index alone) so the
 * caller gets a clear field-level message instead of a raw Prisma P2002.
 */
async function assertNameAvailable(name, exceptId = null) {
  const existing = await prisma.department.findUnique({
    where: { name },
    select: { id: true },
  });

  if (existing && existing.id !== exceptId) {
    throw ApiError.badRequest(`A department named "${name}" already exists`, 'DUPLICATE_NAME');
  }
}

module.exports = { list, getById, create, update };
