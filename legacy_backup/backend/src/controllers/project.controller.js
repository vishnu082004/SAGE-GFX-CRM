const service = require('../services/project.service');
const asyncHandler = require('../utils/asyncHandler');
const { ok } = require('../utils/response');

const list = asyncHandler(async (req, res) =>
  ok(res, await service.list(req.query, req.user), 'Projects')
);

const options = asyncHandler(async (req, res) =>
  ok(res, { projects: await service.options(req.user, req.query) }, 'Project options')
);

const getById = asyncHandler(async (req, res) =>
  ok(res, { project: await service.getById(req.params.id, req.user) }, 'Project')
);

/** GET /api/projects/:id/detail — client, team, tasks, content, deadlines, progress, comms, activity. */
const detail = asyncHandler(async (req, res) =>
  ok(res, await service.getDetail(req.params.id, req.user), 'Project detail')
);

const create = asyncHandler(async (req, res) =>
  ok(res, { project: await service.create(req.body, req.user) }, 'Project created', 201)
);

const update = asyncHandler(async (req, res) =>
  ok(res, { project: await service.update(req.params.id, req.body, req.user) }, 'Project updated')
);

const setMembers = asyncHandler(async (req, res) =>
  ok(
    res,
    { team: await service.setMembers(req.params.id, req.body.memberIds, req.user) },
    'Project team updated'
  )
);

const remove = asyncHandler(async (req, res) =>
  ok(res, await service.remove(req.params.id, req.user), 'Project deleted')
);

module.exports = { list, options, getById, detail, create, update, setMembers, remove };
