const { Router } = require('express');
const { z } = require('zod');

const service = require('../services/communication.service');
const validate = require('../middleware/validate');
const asyncHandler = require('../utils/asyncHandler');
const { authenticate } = require('../middleware/auth');
const { ok } = require('../utils/response');
const { isValidDateKey } = require('../utils/productionDeadline');

const router = Router();

const TYPES = ['whatsapp', 'phone', 'email', 'meeting', 'other'];

const blankToNull = (schema) => z.preprocess((v) => (v === '' ? null : v), schema);
const dateKey = (label) =>
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/, `${label} must be YYYY-MM-DD`).refine(isValidDateKey, `${label} is not a real calendar date`);
const text = (max, label) =>
  z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? null : v),
    z.string().trim().max(max, `${label} must be at most ${max} characters`).nullable().optional()
  );
const id = z.coerce.number().int().positive().max(2147483647);

const fields = {
  clientId: id,
  projectId: blankToNull(id.nullable()).optional(),
  // The Content Calendar item id (as returned by /api/content), not an internal id.
  contentId: blankToNull(id.nullable()).optional(),
  commType: z.enum(TYPES, { errorMap: () => ({ message: `Type must be one of: ${TYPES.join(', ')}` }) }),
  commDate: dateKey('Date'),
  commTime: blankToNull(
    z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Time must be HH:MM (24-hour)').nullable()
  ).optional(),
  message: text(10000, 'Message'),
  notes: text(10000, 'Notes'),
  followUpDate: blankToNull(dateKey('Follow-up date').nullable()).optional(),
};

const createSchema = z
  .object(fields)
  .refine((d) => d.message || d.notes, { message: 'Enter a message or notes', path: ['message'] });

const updateSchema = z
  .object(Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, v.optional()])))
  .refine((d) => Object.keys(d).length > 0, { message: 'Provide at least one field to update' });

const listSchema = z.object({
  search: z.string().trim().max(100).optional(),
  type: z.enum(TYPES).optional(),
  clientId: id.optional(),
  projectId: id.optional(),
  contentId: id.optional(),
  addedById: id.optional(),
  from: dateKey('from').optional(),
  to: dateKey('to').optional(),
  followUp: z.enum(['due', 'upcoming', 'any']).optional(),
  sortDir: z.enum(['asc', 'desc']).optional(),
  page: z.coerce.number().int().positive().max(2147483647).optional(),
  limit: z.coerce.number().int().positive().max(100).optional(),
});

const idParam = validate(z.object({ id }), 'params');

/** All routes need login; visibility and edit rights are applied per record in the service. */
router.use(authenticate);

router.get('/', validate(listSchema, 'query'), asyncHandler(async (req, res) =>
  ok(res, await service.list(req.query, req.user), 'Communications')
));

router.post('/', validate(createSchema), asyncHandler(async (req, res) =>
  ok(res, { communication: await service.create(req.body, req.user) }, 'Communication logged', 201)
));

router.get('/:id', idParam, asyncHandler(async (req, res) =>
  ok(res, { communication: await service.getById(req.params.id, req.user) }, 'Communication')
));

router.put('/:id', idParam, validate(updateSchema), asyncHandler(async (req, res) =>
  ok(res, { communication: await service.update(req.params.id, req.body, req.user) }, 'Communication updated')
));

module.exports = router;
