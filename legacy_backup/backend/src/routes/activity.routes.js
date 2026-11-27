const { Router } = require('express');
const { z } = require('zod');

const service = require('../services/activity.service');
const validate = require('../middleware/validate');
const asyncHandler = require('../utils/asyncHandler');
const { authenticate, authorize } = require('../middleware/auth');
const { ok } = require('../utils/response');
const { isValidDateKey } = require('../utils/productionDeadline');

const router = Router();

/**
 * Admin-only, read-only. There is intentionally no POST/PUT/PATCH/DELETE: entries
 * are written by the services that perform the actions, and the table itself
 * rejects updates and deletes.
 */
router.use(authenticate, authorize('admin'));

const dateKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD').refine(isValidDateKey, 'Not a real calendar date');
const id = z.coerce.number().int().positive().max(2147483647);

router.get('/options', asyncHandler(async (req, res) => ok(res, await service.options(), 'Activity log options')));

router.get(
  '/',
  validate(
    z.object({
      userId: id.optional(),
      system: z.enum(['true']).transform(() => true).optional(),
      action: z.string().trim().max(100).optional(),
      category: z.enum(service.CATEGORIES).optional(),
      entityType: z.string().trim().max(50).optional(),
      entityId: id.optional(),
      search: z.string().trim().max(100).optional(),
      from: dateKey.optional(),
      to: dateKey.optional(),
      sortDir: z.enum(['asc', 'desc']).optional(),
      page: z.coerce.number().int().positive().max(2147483647).optional(),
      limit: z.coerce.number().int().positive().max(200).optional(),
    }),
    'query'
  ),
  asyncHandler(async (req, res) => ok(res, await service.search(req.query), 'Activity logs'))
);

router.get(
  '/:id',
  validate(z.object({ id }), 'params'),
  asyncHandler(async (req, res) => ok(res, { log: await service.getById(req.params.id) }, 'Activity log entry'))
);

module.exports = router;
