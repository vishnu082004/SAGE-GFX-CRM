const { Router } = require('express');
const { z } = require('zod');

const service = require('../services/notification.service');
const validate = require('../middleware/validate');
const asyncHandler = require('../utils/asyncHandler');
const { authenticate } = require('../middleware/auth');
const { ok } = require('../utils/response');

const router = Router();

/**
 * Every route works on the signed-in user's own notifications only; there is no
 * user id parameter anywhere, for admins included.
 */
router.use(authenticate);

router.get(
  '/',
  validate(
    z.object({
      status: z.enum(['all', 'unread', 'read']).optional(),
      type: z.enum(Object.keys(service.LABELS)).optional(),
      page: z.coerce.number().int().positive().max(2147483647).optional(),
      limit: z.coerce.number().int().positive().max(100).optional(),
    }),
    'query'
  ),
  asyncHandler(async (req, res) => ok(res, await service.list(req.user, req.query), 'Notifications'))
);

router.get(
  '/unread-count',
  asyncHandler(async (req, res) => ok(res, { unreadCount: await service.unreadCount(req.user) }, 'Unread count'))
);

// Declared before '/:id/...' routes.
router.patch(
  '/read-all',
  asyncHandler(async (req, res) => ok(res, await service.markAllRead(req.user), 'All notifications marked as read'))
);

const idParam = validate(z.object({ id: z.coerce.number().int().positive().max(2147483647) }), 'params');

router.patch(
  '/:id/read',
  idParam,
  asyncHandler(async (req, res) => ok(res, await service.setRead(req.user, req.params.id, true), 'Marked as read'))
);

router.patch(
  '/:id/unread',
  idParam,
  asyncHandler(async (req, res) => ok(res, await service.setRead(req.user, req.params.id, false), 'Marked as unread'))
);

module.exports = router;
