const service = require('../services/task.service');
const asyncHandler = require('../utils/asyncHandler');
const { ok } = require('../utils/response');

const list = asyncHandler(async (req, res) => ok(res, await service.list(req.query, req.user), 'Tasks'));

/** GET /api/tasks/:id — task with comments, history, and the caller's permissions. */
const getById = asyncHandler(async (req, res) =>
  ok(res, await service.getDetail(req.params.id, req.user), 'Task')
);

const create = asyncHandler(async (req, res) =>
  ok(res, { task: await service.create(req.body, req.user) }, 'Task created', 201)
);

const update = asyncHandler(async (req, res) =>
  ok(res, { task: await service.update(req.params.id, req.body, req.user) }, 'Task updated')
);

const changeStatus = asyncHandler(async (req, res) =>
  ok(res, { task: await service.changeStatus(req.params.id, req.body.status, req.user) }, 'Task status updated')
);

const changePriority = asyncHandler(async (req, res) =>
  ok(
    res,
    { task: await service.changePriority(req.params.id, req.body.priority, req.user) },
    'Task priority updated'
  )
);

const assign = asyncHandler(async (req, res) => {
  const task = await service.assign(req.params.id, req.body.assigneeId, req.user);
  return ok(res, { task }, task.assignee ? `Task assigned to ${task.assignee.name}` : 'Task unassigned');
});

const listComments = asyncHandler(async (req, res) =>
  ok(res, { comments: await service.listComments(req.params.id, req.user) }, 'Comments')
);

const addComment = asyncHandler(async (req, res) =>
  ok(res, { comment: await service.addComment(req.params.id, req.body.comment, req.user) }, 'Comment added', 201)
);

const listHistory = asyncHandler(async (req, res) =>
  ok(res, { history: await service.listHistory(req.params.id, req.user) }, 'Task history')
);

const remove = asyncHandler(async (req, res) => ok(res, await service.remove(req.params.id, req.user), 'Task deleted'));

module.exports = {
  list,
  getById,
  create,
  update,
  changeStatus,
  changePriority,
  assign,
  listComments,
  addComment,
  listHistory,
  remove,
};
