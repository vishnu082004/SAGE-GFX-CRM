const service = require('../services/client.service');
const asyncHandler = require('../utils/asyncHandler');
const { ok } = require('../utils/response');

const list = asyncHandler(async (req, res) =>
  ok(res, await service.list(req.query, req.user), 'Clients')
);

const options = asyncHandler(async (req, res) =>
  ok(res, { clients: await service.options(req.user) }, 'Client options')
);

const getById = asyncHandler(async (req, res) =>
  ok(res, { client: await service.getById(req.params.id, req.user) }, 'Client')
);

/** GET /api/clients/:id/overview — the Client 360° payload. */
const overview = asyncHandler(async (req, res) =>
  ok(res, await service.get360(req.params.id, req.user), 'Client overview')
);

const create = asyncHandler(async (req, res) =>
  ok(res, { client: await service.create(req.body, req.user) }, 'Client created', 201)
);

const update = asyncHandler(async (req, res) =>
  ok(res, { client: await service.update(req.params.id, req.body, req.user) }, 'Client updated')
);

const setStatus = asyncHandler(async (req, res) =>
  ok(
    res,
    { client: await service.setStatus(req.params.id, req.body.status, req.user) },
    'Client status updated'
  )
);

const remove = asyncHandler(async (req, res) =>
  ok(res, await service.remove(req.params.id, req.user), 'Client deleted')
);

module.exports = { list, options, getById, overview, create, update, setStatus, remove };
