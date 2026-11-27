const { Router } = require('express');

const controller = require('../controllers/task.controller');
const validate = require('../middleware/validate');
const { authenticate, authorize } = require('../middleware/auth');
const v = require('../validators/task.validator');

const router = Router();
const adminOnly = authorize('admin');
const idParam = validate(v.idParamSchema, 'params');

/**
 * Access model:
 *   - Reads: row-scoped in the service (assigned / created / project member).
 *   - PUT and PATCH status: open to employees at the route level, but the
 *     service restricts them to their own assigned tasks, to the `notes` field,
 *     and to an employee-permitted set of statuses.
 *   - Comments: anyone who can see the task.
 *   - Create, priority, assignment, delete: admin-only here, before the service.
 */
router.use(authenticate);

router.get('/', validate(v.listTasksSchema, 'query'), controller.list);
router.get('/:id', idParam, controller.getById);
router.get('/:id/comments', idParam, controller.listComments);
router.get('/:id/history', idParam, controller.listHistory);

router.post('/:id/comments', idParam, validate(v.commentSchema), controller.addComment);
router.put('/:id', idParam, validate(v.updateTaskSchema), controller.update);
router.patch('/:id/status', idParam, validate(v.statusSchema), controller.changeStatus);

router.post('/', adminOnly, validate(v.createTaskSchema), controller.create);
router.patch('/:id/priority', adminOnly, idParam, validate(v.prioritySchema), controller.changePriority);
router.patch('/:id/assign', adminOnly, idParam, validate(v.assignSchema), controller.assign);
router.delete('/:id', adminOnly, idParam, controller.remove);

module.exports = router;
