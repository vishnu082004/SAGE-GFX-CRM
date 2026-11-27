const { Router } = require('express');
const { z } = require('zod');

const service = require('../services/content.service');
const workspaceService = require('../services/contentWorkspace.service');
const validate = require('../middleware/validate');
const asyncHandler = require('../utils/asyncHandler');
const { authenticate, authorize } = require('../middleware/auth');
const { ok } = require('../utils/response');
const { isValidDateKey } = require('../utils/productionDeadline');

const { CONTENT_CALENDAR_DEPARTMENTS, canAccessContentCalendar } = require('../constants/departments');

const router = Router();

// --- field schemas ---------------------------------------------------------

const dateKey = (label) =>
  z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, `${label} must be YYYY-MM-DD`)
    // Strict: 2026-02-30 is rejected rather than silently becoming 2 March.
    .refine(isValidDateKey, `${label} is not a real calendar date`);

const optionalDate = (label) =>
  z.preprocess((v) => (v === '' ? null : v), dateKey(label).nullable().optional());

const text = (max, label) =>
  z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? null : v),
    z.string().trim().max(max, `${label} must be at most ${max} characters`).nullable().optional()
  );

const id = z.coerce.number().int().positive().max(2147483647);

const fields = {
  contentDate: dateKey('Content date'),
  clientId: id.nullable().optional(),
  clientName: z.string().trim().max(150).nullable().optional(),
  platform: z.string().trim().min(1, 'Platform is required').max(50),
  department: z.enum(CONTENT_CALENDAR_DEPARTMENTS, { required_error: 'Choose an eligible department' }),
  contentType: text(50, 'Content type'),
  topic: z.string().trim().min(2, 'Topic must be at least 2 characters').max(200),
  caption: text(5000, 'Caption'),
  postLink: text(500, 'Post link'),
  notes: text(5000, 'Notes'),
  smmOwnerId: id.optional(),
  finalDeadline: optionalDate('Final deadline'),
  // No designDeadline: the production deadline is always derived from the final
  // deadline (final − 2 days) and cannot be entered.
};

const createSchema = z.object({ ...fields, requestId: z.string().uuid().optional() });
const updateFields = Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, v.optional()]));
updateFields.contentDate = optionalDate('Content date');
updateFields.clientId = id.nullable().optional();
updateFields.platform = z.string().trim().max(50).nullable().optional();
updateFields.topic = z.string().trim().max(200).nullable().optional();
updateFields.department = z.enum(CONTENT_CALENDAR_DEPARTMENTS).nullable().optional();
const updateSchema = z
  .object(updateFields)
  .refine((d) => Object.keys(d).length > 0, { message: 'Provide at least one field to update' });

/**
 * The sheet ID. Validated here so a malformed value never reaches Google; the
 * script validates again, and "not found" comes back from it as a 404.
 */
const idParam = z.object({
  id: z
    .string()
    .regex(/^[1-9]\d{0,9}$/, 'Invalid content ID')
    .transform(Number),
});

const listSchema = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'month must be YYYY-MM').optional(),
  fromDate: dateKey('Start date').optional(),
  toDate: dateKey('End date').optional(),
  clientId: id.optional(),
  status: z.enum(Object.keys(service.STAGE_LABELS)).optional(),
  platform: z.string().trim().max(50).optional(),
  department: z.enum([...CONTENT_CALENDAR_DEPARTMENTS, 'Unassigned']).optional(),
  search: z.string().trim().max(100).optional(),
  // true = read the sheet now instead of the cache (the Refresh button).
  refresh: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
}).refine((q) => !q.fromDate || !q.toDate || q.fromDate <= q.toDate, {
  path: ['toDate'],
  message: 'End date must be on or after start date',
});

const decision = z.enum(['approved', 'changes_requested'], {
  errorMap: () => ({ message: 'decision must be "approved" or "changes_requested"' }),
});
const feedback = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
  z.string().trim().max(5000).optional()
);

const actionSchemas = {
  submit_plan: z.object({ note: feedback }),
  record_plan_feedback: z.object({ decision, feedback }),
  assign_production: z.object({ designerId: id }),
  submit_production: z.object({ note: feedback }),
  smm_review: z.object({ decision, feedback }),
  record_final_feedback: z.object({ decision, feedback }),
  publish: z.object({
    publishedDate: optionalDate('Published date'),
    postLink: z.preprocess(
      (v) => (v === '' ? undefined : v),
      z.string().trim().max(500).url('Post link must be a URL').refine((u) => /^https?:\/\//i.test(u), 'Post link must be http(s)').optional()
    ),
  }),
  cancel: z.object({ reason: feedback }),
};

/** Validates the body against the schema of the action named in the URL. */
function validateAction(req, res, next) {
  const schema = actionSchemas[req.params.action];
  if (!schema) return next(); // the service answers 404 for unknown actions
  return validate(schema)(req, res, next);
}

// --- routes ----------------------------------------------------------------

/**
 * Everything requires login. Reads use the existing record visibility rules.
 * Every content mutation is gated by the authenticated Admin role at both
 * route and service layers.
 */
router.use(authenticate);
// The calendar is a department module. Admins retain their operational access;
// employee and manager accounts must belong to one of its three departments.
router.use((req, res, next) => {
  if (canAccessContentCalendar(req.user)) return next();
  return next(require('../utils/ApiError').forbidden('Content Calendar is not available to your department', 'CONTENT_DEPARTMENT_FORBIDDEN'));
});
const adminOnly = authorize('admin');

router.get('/', validate(listSchema, 'query'), asyncHandler(async (req, res) =>
  ok(res, await service.list(req.query, req.user), 'Content calendar')
));

// Declared before '/:id' so "options" and "production-deadline" are not parsed as IDs.
router.get(
  '/production-deadline',
  // Deliberately not date-validated here: the deadline rules report a missing or
  // invalid date with the same codes the workflow uses.
  validate(z.object({ finalDeadline: z.string().max(40).optional() }), 'query'),
  asyncHandler(async (req, res) =>
    ok(res, service.productionPreview(req.query.finalDeadline, req.user), 'Production deadline')
  )
);

router.get('/options', asyncHandler(async (req, res) =>
  ok(res, await service.options(req.user), 'Content form options')
));

const workspaceDepartment = z.enum([...workspaceService.DEPARTMENTS, 'Designing', 'Cinematographer', 'All Departments']);
const workspaceVersionFields = {
  department: z.enum([...workspaceService.DEPARTMENTS, 'Designing', 'Cinematographer']),
  expectedVersion: z.number().int().positive(),
};
const workspaceMutationSchemas = {
  workspaceSave: z.object({ ...workspaceVersionFields, columns: z.array(z.record(z.unknown())).max(100), rows: z.array(z.record(z.unknown())).max(5000) }),
  workspaceAddRow: z.object({ ...workspaceVersionFields, row: z.object({ id: z.string().max(80).optional(), cells: z.record(z.unknown()) }) }),
  workspaceUpdateCell: z.object({ ...workspaceVersionFields, rowId: z.string().min(1).max(80), columnId: z.string().min(1).max(80), value: z.union([z.string().max(5000), z.number(), z.boolean(), z.null()]) }),
  workspaceDeleteRow: z.object({ ...workspaceVersionFields, rowId: z.string().min(1).max(80) }),
  workspaceAddColumn: z.object({ ...workspaceVersionFields, column: z.record(z.unknown()) }),
  workspaceUpdateHeader: z.object({ ...workspaceVersionFields, columnId: z.string().min(1).max(80), name: z.string().trim().min(1).max(100) }),
  workspaceDeleteColumn: z.object({ ...workspaceVersionFields, columnId: z.string().min(1).max(80) }),
};
function validateWorkspaceMutation(req, res, next) {
  const schema = workspaceMutationSchemas[req.params.action];
  return schema ? validate(schema)(req, res, next) : next();
}

router.get('/workspace', validate(z.object({ department: workspaceDepartment.optional() }), 'query'), asyncHandler(async (req, res) =>
  ok(res, await workspaceService.list(req.user, req.query.department || req.user.department?.name), 'Content workspace')
));

router.get('/workspace/actions/:action',
  validate(z.object({ action: z.enum(['workspaceList', 'workspaceGet']) }), 'params'),
  validate(z.object({ department: workspaceDepartment.optional() }), 'query'),
  asyncHandler(async (req, res) => {
    const department = req.query.department || req.user.department?.name;
    const result = req.params.action === 'workspaceGet'
      ? await workspaceService.get(req.user, department)
      : await workspaceService.list(req.user, department);
    return ok(res, result, 'Content workspace');
  })
);

router.post('/workspace', adminOnly, validate(z.object({
  department: z.enum([...workspaceService.DEPARTMENTS, 'Designing', 'Cinematographer']),
  expectedVersion: z.number().int().positive(),
  columns: z.array(z.record(z.unknown())).max(100),
  rows: z.array(z.record(z.unknown())).max(5000),
})), asyncHandler(async (req, res) =>
  ok(res, await workspaceService.save(req.user, req.body), 'Content workspace saved')
));

router.post('/workspace/actions/:action', adminOnly,
  validate(z.object({ action: z.enum(['workspaceSave', ...workspaceService.MUTATION_ACTIONS]) }), 'params'),
  validateWorkspaceMutation,
  asyncHandler(async (req, res) => ok(res,
    await workspaceService.mutate(req.user, req.params.action, req.body),
    'Content workspace updated'
  ))
);

router.post('/', validate(createSchema), asyncHandler(async (req, res) =>
  ok(res, { item: await service.create(req.body, req.user) }, 'Content created', 201)
));

router.get('/:id', validate(idParam, 'params'), asyncHandler(async (req, res) =>
  ok(res, await service.get(req.params.id, req.user), 'Content item')
));

router.put('/:id', validate(idParam, 'params'), validate(updateSchema), asyncHandler(async (req, res) =>
  ok(res, { item: await service.update(req.params.id, req.body, req.user) }, 'Content updated')
));

router.delete('/:id', validate(idParam, 'params'), asyncHandler(async (req, res) =>
  ok(res, await service.remove(req.params.id, req.user), 'Content deleted')
));

router.post(
  '/:id/actions/:action',
  authorize('admin', 'department_manager', 'employee'),
  validate(idParam.extend({ action: z.string().max(40) }), 'params'),
  validateAction,
  asyncHandler(async (req, res) =>
    ok(res, await service.runAction(req.params.id, req.params.action, req.body, req.user), 'Workflow updated')
  )
);

module.exports = router;
