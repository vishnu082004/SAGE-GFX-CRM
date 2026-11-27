const { Router } = require('express');
const { z } = require('zod');

const { prisma } = require('../config/database');
const reports = require('../services/report.service');
const exporter = require('../services/reportExport.service');
const activity = require('../services/activity.service');
const validate = require('../middleware/validate');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const { authenticate, authorize } = require('../middleware/auth');
const { ok } = require('../utils/response');

const router = Router();

/** Reports are admin-only (architecture §7: employees cannot view reports). */
router.use(authenticate, authorize('admin'));

const TASK_STATUSES = ['to_do', 'in_progress', 'waiting', 'pending_approval', 'revision_required', 'completed', 'cancelled'];
const id = z.coerce.number().int().positive().max(2147483647);

/**
 * Month + year may be sent as `month=2026-09`, or as `year=2026&month=9`.
 * Both normalise to "YYYY-MM".
 */
const periodFields = {
  month: z.string().trim().max(7),
  year: z.coerce.number().int().min(2000).max(2100).optional(),
};
function normalisePeriod(q) {
  let month = q.month;
  if (q.year !== undefined) {
    const m = Number(month);
    if (!Number.isInteger(m) || m < 1 || m > 12) throw ApiError.badRequest('month must be 1–12 when year is given', 'INVALID_MONTH');
    month = `${q.year}-${String(m).padStart(2, '0')}`;
  }
  return { ...q, month };
}

const common = { ...periodFields, status: z.enum(TASK_STATUSES).optional(), projectId: id.optional() };
const schemas = {
  employee: z.object({ ...common, employeeId: id, clientId: id.optional(), departmentId: id.optional() }),
  client: z.object({ ...common, clientId: id }),
  department: z.object({ ...common, departmentId: id, clientId: id.optional() }),
};
const builders = { employee: reports.employeeReport, client: reports.clientReport, department: reports.departmentReport };

function parse(type, query) {
  const schema = schemas[type];
  if (!schema) throw ApiError.notFound(`Unknown report "${type}"`);
  const result = schema.safeParse(query);
  if (!result.success) {
    throw ApiError.badRequest(result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '), 'VALIDATION_ERROR');
  }
  return normalisePeriod(result.data);
}

/** Human-readable filter lines for exports — names and codes, never ids. */
async function filterLabels(q) {
  const labels = [];
  if (q.status) labels.push(['Status', q.status.replace(/_/g, ' ')]);
  if (q.projectId) {
    const p = await prisma.project.findUnique({ where: { id: q.projectId }, select: { name: true, projectCode: true } });
    labels.push(['Project', p ? `${p.name}${p.projectCode ? ` (${p.projectCode})` : ''}` : 'Unknown project']);
  }
  if (q.clientId && q.employeeId) {
    const c = await prisma.client.findUnique({ where: { id: q.clientId }, select: { name: true, clientCode: true } });
    labels.push(['Client', c ? `${c.name}${c.clientCode ? ` (${c.clientCode})` : ''}` : 'Unknown client']);
  }
  if (q.clientId && q.departmentId) {
    const c = await prisma.client.findUnique({ where: { id: q.clientId }, select: { name: true, clientCode: true } });
    labels.push(['Client', c ? `${c.name}${c.clientCode ? ` (${c.clientCode})` : ''}` : 'Unknown client']);
  }
  return labels;
}

router.get('/options', asyncHandler(async (req, res) => ok(res, await reports.options(), 'Report options')));

router.get(
  '/:type/export',
  validate(z.object({ type: z.enum(['employee', 'client', 'department']) }), 'params'),
  asyncHandler(async (req, res) => {
    const { format = 'pdf', ...rest } = req.query;
    if (!exporter.FORMATS[format]) throw ApiError.badRequest('format must be pdf, xlsx or csv', 'INVALID_FORMAT');

    const q = parse(req.params.type, rest);
    const report = await builders[req.params.type](q);
    const { buffer, mime, fileName, document } = await exporter.exportReport(report, format, { filterLabels: await filterLabels(q) });

    await activity.log(null, {
      userId: req.user.id,
      action: 'REPORT_EXPORTED',
      entityType: 'report',
      description: `Exported ${document.title} (${format.toUpperCase()}) for ${document.subject}, ${document.month}`,
    });

    res.setHeader('Content-Type', mime);
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.setHeader('Content-Length', buffer.length);
    res.setHeader('Cache-Control', 'no-store');
    res.end(buffer);
  })
);

router.get(
  '/:type',
  validate(z.object({ type: z.enum(['employee', 'client', 'department']) }), 'params'),
  asyncHandler(async (req, res) => {
    const q = parse(req.params.type, req.query);
    ok(res, await builders[req.params.type](q), 'Report');
  })
);

module.exports = router;
