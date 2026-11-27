const { Router } = require('express');
const { z } = require('zod');

const service = require('../services/attendance.service');
const validate = require('../middleware/validate');
const asyncHandler = require('../utils/asyncHandler');
const { authenticate, authorize } = require('../middleware/auth');
const { ok } = require('../utils/response');

const router = Router();
const adminOnly = authorize('admin');

const month = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'month must be YYYY-MM');
const dateKey = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Dates must be YYYY-MM-DD')
  .refine((v) => !Number.isNaN(Date.parse(`${v}T00:00:00Z`)), 'Invalid date');
const id = z.coerce.number().int().positive().max(2147483647);

const currentMonth = () => service.businessDateKey().slice(0, 7);

/**
 * Nothing here records attendance — login and logout do that. These endpoints
 * only read it, plus one admin correction for missed logouts.
 *
 *   /me/*      the signed-in user's own attendance (any role)
 *   everything else: admin only
 */
router.use(authenticate);

// --- own attendance --------------------------------------------------------

router.get(
  '/me/today',
  asyncHandler(async (req, res) => ok(res, await service.myToday(req.user.id), 'Today'))
);

router.get(
  '/me',
  validate(z.object({ month: month.optional() }), 'query'),
  asyncHandler(async (req, res) =>
    ok(res, await service.userMonth(req.user.id, req.query.month || currentMonth()), 'My attendance')
  )
);

// --- admin -----------------------------------------------------------------

router.get(
  '/daily',
  adminOnly,
  validate(z.object({ date: dateKey.optional(), departmentId: id.optional() }), 'query'),
  asyncHandler(async (req, res) =>
    ok(
      res,
      await service.daily(req.query.date || service.businessDateKey(), req.query),
      'Daily attendance'
    )
  )
);

router.get(
  '/monthly',
  adminOnly,
  validate(z.object({ month: month.optional(), departmentId: id.optional() }), 'query'),
  asyncHandler(async (req, res) =>
    ok(res, await service.monthly(req.query.month || currentMonth(), req.query), 'Monthly attendance')
  )
);

router.get(
  '/users/:userId',
  adminOnly,
  validate(z.object({ userId: id }), 'params'),
  validate(z.object({ month: month.optional() }), 'query'),
  asyncHandler(async (req, res) =>
    ok(
      res,
      await service.userMonth(req.params.userId, req.query.month || currentMonth()),
      'Employee attendance'
    )
  )
);

router.get(
  '/sessions',
  adminOnly,
  validate(
    z.object({
      userId: id.optional(),
      status: z.enum(['open', 'closed', 'auto_closed']).optional(),
      from: dateKey.optional(),
      to: dateKey.optional(),
      page: z.coerce.number().int().positive().max(2147483647).optional(),
      limit: z.coerce.number().int().positive().max(100).optional(),
    }),
    'query'
  ),
  asyncHandler(async (req, res) => ok(res, await service.sessions(req.query), 'Login/logout history'))
);

router.patch(
  '/sessions/:id',
  adminOnly,
  validate(z.object({ id }), 'params'),
  validate(
    z.object({
      logoutAt: z
        .string({ required_error: 'logoutAt is required' })
        .refine((v) => !Number.isNaN(Date.parse(v)), 'logoutAt must be a valid date-time'),
      notes: z.string().trim().max(500).optional(),
    })
  ),
  asyncHandler(async (req, res) =>
    ok(
      res,
      { session: await service.correctSession(req.params.id, req.body, req.user) },
      'Session corrected'
    )
  )
);

module.exports = router;
