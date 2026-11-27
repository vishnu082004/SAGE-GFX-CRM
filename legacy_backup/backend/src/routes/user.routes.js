const { Router } = require('express');

const controller = require('../controllers/user.controller');
const validate = require('../middleware/validate');
const { authenticate, authorize } = require('../middleware/auth');
const {
  inviteUserSchema,
  updateUserSchema,
  statusSchema,
  listUsersSchema,
  idParamSchema,
} = require('../validators/user.validator');

const router = Router();

/**
 * Employee management is admin-only in full: an employee cannot list, view,
 * create, edit, or change the status of another employee. Applying both guards
 * at the router level means a route added later cannot accidentally ship
 * ungated — it has to opt out explicitly.
 *
 * An employee reads their own record through GET /api/auth/me.
 */
router.use(authenticate);

// Declared before '/:id' so "roles" and "options" are not parsed as ids.
router.get('/roles', authorize('admin'), controller.listRoles);
router.get('/options', authorize('admin'), controller.options);

router.get('/', authorize('admin', 'department_manager'), validate(listUsersSchema, 'query'), controller.list);
// New accounts use a one-time setup link; administrators never set or receive
// an employee password through this endpoint.
router.post('/', authorize('admin'), validate(inviteUserSchema), controller.invite);

router.get('/:id', authorize('admin', 'department_manager'), validate(idParamSchema, 'params'), controller.getById);
router.put(
  '/:id',
  authorize('admin'),
  validate(idParamSchema, 'params'),
  validate(updateUserSchema),
  controller.update
);
router.patch(
  '/:id/status',
  authorize('admin'),
  validate(idParamSchema, 'params'),
  validate(statusSchema),
  controller.setStatus
);
router.post('/:id/password-reset', authorize('admin'), validate(idParamSchema, 'params'), controller.passwordReset);

module.exports = router;
