const MAX_PAGE_SIZE = 100;

/** Normalises page/limit from a validated query into Prisma skip/take. */
function parsePaging(query = {}, defaultLimit = 20) {
  const page = Math.max(1, query.page || 1);
  const limit = Math.min(MAX_PAGE_SIZE, Math.max(1, query.limit || defaultLimit));
  return { page, limit, skip: (page - 1) * limit, take: limit };
}

function buildPagination({ page, limit, skip }, total, returned) {
  return {
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
    hasPrev: page > 1,
    hasNext: skip + returned < total,
  };
}

/**
 * Whitelisted ordering. Anything not in `allowed` falls back to the default, so
 * a query string can never name an arbitrary column.
 */
function buildOrderBy({ sortBy, sortDir } = {}, allowed, fallback) {
  const field = allowed.includes(sortBy) ? sortBy : fallback;
  return { [field]: sortDir === 'desc' ? 'desc' : 'asc' };
}

module.exports = { parsePaging, buildPagination, buildOrderBy, MAX_PAGE_SIZE };
