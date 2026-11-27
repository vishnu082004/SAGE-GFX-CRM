const service = require('../services/user.service');
const asyncHandler = require('../utils/asyncHandler');
const { ok } = require('../utils/response');

/** GET /api/users — admin only; supports search, filters, sorting, pagination. */
const list = asyncHandler(async (req, res) => {
  const { users, pagination } = await service.listForActor(req.query, req.user);
  return ok(res, { users, pagination }, 'Employees');
});

const getById = asyncHandler(async (req, res) =>
  ok(res, { user: await service.getByIdForActor(req.params.id, req.user) }, 'Employee')
);

const create = asyncHandler(async (req, res) =>
  ok(res, { user: await service.create(req.body, req.user) }, 'Employee created', 201)
);

/**
 * `req.user` is passed as the actor so the service can block the self-lockout
 * cases (deactivating yourself, changing your own role).
 */
const update = asyncHandler(async (req, res) =>
  ok(res, { user: await service.update(req.params.id, req.body, req.user) }, 'Employee updated')
);

const setStatus = asyncHandler(async (req, res) => {
  const user = await service.setStatus(req.params.id, req.body.status, req.user);
  const message = user.status === 'active' ? 'Employee activated' : 'Employee deactivated';
  return ok(res, { user }, message);
});

/** GET /api/users/roles — the assignable roles, for the admin form's dropdown. */
const listRoles = asyncHandler(async (req, res) =>
  ok(res, { roles: await service.listRoles() }, 'Roles')
);

/** GET /api/users/options — active employees for assignment dropdowns. */
const options = asyncHandler(async (req, res) =>
  ok(res, { users: await service.options() }, 'Employee options')
);

const invite = asyncHandler(async (req, res) =>
  ok(res, await service.invite(req.body, req.user), 'Employee invitation created', 201)
);

const passwordReset = asyncHandler(async (req, res) =>
  ok(res, await service.issuePasswordReset(req.params.id, req.user), 'Password reset link created')
);

module.exports = { list, getById, create, invite, passwordReset, update, setStatus, listRoles, options };
