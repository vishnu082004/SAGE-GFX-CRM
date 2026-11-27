const { Router } = require('express');
const { z } = require('zod');

const service = require('../services/dashboard.service');
const validate = require('../middleware/validate');
const asyncHandler = require('../utils/asyncHandler');
const { authenticate, authorize } = require('../middleware/auth');
const adminDashboard = require('../services/adminDashboard.service');
const { ok } = require('../utils/response');

const router = Router();

const querySchema = z.object({
  // The caller's local calendar date. Bounded to ±1 day of the server's date so
  // it can correct for timezone, but not be used to look at arbitrary days.
  today: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'today must be YYYY-MM-DD')
    .transform((v) => new Date(`${v}T00:00:00.000Z`))
    .refine((d) => !Number.isNaN(d.getTime()) && Math.abs(d - Date.now()) <= 2 * 86400000, {
      message: 'today must be within a day of the current date',
    })
    .optional(),
});

/**
 * GET /api/dashboard/me — the signed-in user's own work. There is no user id
 * parameter: the only person whose dashboard can be requested is the caller.
 */
router.get(
  '/me',
  authenticate,
  validate(querySchema, 'query'),
  asyncHandler(async (req, res) =>
    ok(res, await service.forUser(req.user, req.query), 'Dashboard')
  )
);

/** GET /api/dashboard/admin — organisation-wide figures, admins only. */
router.get(
  '/admin',
  authenticate,
  authorize('admin'),
  asyncHandler(async (req, res) => ok(res, await adminDashboard.build(), 'Admin dashboard'))
);

module.exports = router;
