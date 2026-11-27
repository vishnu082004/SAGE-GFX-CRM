const { Router } = require('express');

const controller = require('../controllers/department.controller');
const validate = require('../middleware/validate');
const { authenticate, authorize } = require('../middleware/auth');
const {
  createDepartmentSchema,
  updateDepartmentSchema,
  listDepartmentsSchema,
  idParamSchema,
} = require('../validators/department.validator');

const router = Router();

// Every department route requires a session; writes additionally require admin.
router.use(authenticate);

router.get('/', validate(listDepartmentsSchema, 'query'), controller.list);
router.get('/:id', validate(idParamSchema, 'params'), controller.getById);

router.post('/', authorize('admin'), validate(createDepartmentSchema), controller.create);
router.put(
  '/:id',
  authorize('admin'),
  validate(idParamSchema, 'params'),
  validate(updateDepartmentSchema),
  controller.update
);

module.exports = router;
