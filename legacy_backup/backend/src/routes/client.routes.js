const { Router } = require('express');

const controller = require('../controllers/client.controller');
const validate = require('../middleware/validate');
const { authenticate, authorize } = require('../middleware/auth');
const v = require('../validators/client.validator');

const router = Router();
const adminOnly = authorize('admin');
const idParam = validate(v.idParamSchema, 'params');

// Reads are open to any signed-in user but row-scoped in the service
// (employees see only clients their work touches). Writes are admin-only.
router.use(authenticate);

router.get('/', validate(v.listClientsSchema, 'query'), controller.list);
router.get('/options', controller.options);
router.get('/:id', idParam, controller.getById);
router.get('/:id/overview', idParam, controller.overview);

router.post('/', adminOnly, validate(v.createClientSchema), controller.create);
router.put('/:id', adminOnly, idParam, validate(v.updateClientSchema), controller.update);
router.patch('/:id/status', adminOnly, idParam, validate(v.statusSchema), controller.setStatus);
router.delete('/:id', adminOnly, idParam, controller.remove);

module.exports = router;
