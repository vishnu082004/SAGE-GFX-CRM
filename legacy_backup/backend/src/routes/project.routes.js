const { Router } = require('express');

const controller = require('../controllers/project.controller');
const validate = require('../middleware/validate');
const { authenticate, authorize } = require('../middleware/auth');
const v = require('../validators/project.validator');

const router = Router();
const adminOnly = authorize('admin');
const idParam = validate(v.idParamSchema, 'params');

// Reads are row-scoped in the service (employees see projects they belong to or
// hold a task in). Every write is admin-only.
router.use(authenticate);

router.get('/', validate(v.listProjectsSchema, 'query'), controller.list);
router.get('/options', validate(v.optionsSchema, 'query'), controller.options);
router.get('/:id', idParam, controller.getById);
router.get('/:id/detail', idParam, controller.detail);

router.post('/', adminOnly, validate(v.createProjectSchema), controller.create);
router.put('/:id', adminOnly, idParam, validate(v.updateProjectSchema), controller.update);
router.put('/:id/members', adminOnly, idParam, validate(v.membersSchema), controller.setMembers);
router.delete('/:id', adminOnly, idParam, controller.remove);

module.exports = router;
