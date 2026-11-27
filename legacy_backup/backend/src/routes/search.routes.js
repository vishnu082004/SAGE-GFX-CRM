const { Router } = require('express');
const { z } = require('zod');

const service = require('../services/search.service');
const validate = require('../middleware/validate');
const asyncHandler = require('../utils/asyncHandler');
const { authenticate } = require('../middleware/auth');
const { ok } = require('../utils/response');

const router = Router();

const querySchema = z.object({
  q: z.string().trim().min(2, 'Type at least 2 characters').max(100),
  limit: z.coerce.number().int().min(1).max(10).optional(),
  types: z
    .string()
    .optional()
    .transform((v) => (v ? v.split(',').map((s) => s.trim()).filter(Boolean) : undefined))
    .refine((v) => !v || v.every((t) => service.GROUPS.includes(t)), { message: `types must be from: ${service.GROUPS.join(', ')}` }),
});

router.get('/', authenticate, validate(querySchema, 'query'), asyncHandler(async (req, res) =>
  ok(res, await service.search(req.query, req.user), 'Search results')
));

module.exports = router;
