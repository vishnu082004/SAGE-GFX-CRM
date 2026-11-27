const service = require('../services/department.service');
const asyncHandler = require('../utils/asyncHandler');
const { ok } = require('../utils/response');

/** GET /api/departments — readable by any signed-in user (needed for filters). */
const list = asyncHandler(async (req, res) =>
  ok(res, { departments: await service.list(req.query) }, 'Departments')
);

const getById = asyncHandler(async (req, res) =>
  ok(res, { department: await service.getById(req.params.id) }, 'Department')
);

const create = asyncHandler(async (req, res) =>
  ok(res, { department: await service.create(req.body, req.user) }, 'Department created', 201)
);

const update = asyncHandler(async (req, res) =>
  ok(res, { department: await service.update(req.params.id, req.body, req.user) }, 'Department updated')
);

module.exports = { list, getById, create, update };
