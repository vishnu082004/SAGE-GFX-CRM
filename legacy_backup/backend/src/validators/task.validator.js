const { z, optionalText, optionalDate, nullableIdInput, idParamSchema, paging, PRIORITIES } = require('./common');

const TASK_STATUSES = [
  'to_do',
  'in_progress',
  'waiting',
  'pending_approval',
  'revision_required',
  'completed',
  'cancelled',
];

const status = z.enum(TASK_STATUSES, {
  errorMap: () => ({ message: `Status must be one of: ${TASK_STATUSES.join(', ')}` }),
});
const priority = z.enum(PRIORITIES, {
  errorMap: () => ({ message: `Priority must be one of: ${PRIORITIES.join(', ')}` }),
});

const title = z
  .string({ required_error: 'Task title is required' })
  .trim()
  .min(2, 'Task title must be at least 2 characters')
  .max(200, 'Task title must be at most 200 characters');

/** "HH:MM" -> Date on 1970-01-01 UTC, which is how Prisma represents a TIME column. */
const dueTime = z
  .string()
  .trim()
  .refine((v) => v === '' || /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(v), 'Due time must be HH:MM')
  .transform((v) => (v === '' ? null : new Date(`1970-01-01T${v.slice(0, 5)}:00.000Z`)))
  .nullable()
  .optional();

const fields = {
  taskCode: optionalText(20, 'Task code'),
  description: optionalText(10000, 'Description'),
  notes: optionalText(10000, 'Notes'),
  clientId: nullableIdInput,
  projectId: nullableIdInput,
  departmentId: nullableIdInput,
  assigneeId: nullableIdInput,
  startDate: optionalDate('Start date'),
  dueDate: optionalDate('Due date'),
  dueTime,
  priority: priority.optional(),
  status: status.optional(),
};

const createTaskSchema = z.object({ title, ...fields });

const updateTaskSchema = z
  .object({ title: title.optional(), ...fields })
  .refine((d) => Object.keys(d).length > 0, { message: 'Provide at least one field to update' });

const statusSchema = z.object({ status });
const prioritySchema = z.object({ priority });

const assignSchema = z.object({
  // null explicitly unassigns. The key is required so an empty body is not
  // mistaken for "unassign".
  assigneeId: z.preprocess(
    (v) => (v === '' ? null : v),
    z.coerce.number().int().positive().max(2147483647).nullable()
  ),
});

const commentSchema = z.object({
  comment: z
    .string({ required_error: 'Comment is required' })
    .trim()
    .min(1, 'Comment cannot be empty')
    .max(5000, 'Comment must be at most 5000 characters'),
});

const dateQuery = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
  .transform((v) => new Date(`${v}T00:00:00.000Z`));

const bool = z.enum(['true', 'false']).transform((v) => v === 'true');

const listTasksSchema = z.object({
  search: z.string().trim().max(100).optional(),
  status: status.optional(),
  priority: priority.optional(),
  clientId: z.coerce.number().int().positive().max(2147483647).optional(),
  projectId: z.coerce.number().int().positive().max(2147483647).optional(),
  departmentId: z.coerce.number().int().positive().max(2147483647).optional(),
  assigneeId: z.union([z.literal('none'), z.coerce.number().int().positive().max(2147483647)]).optional(),
  mine: bool.optional(),
  overdue: bool.optional(),
  dueFrom: dateQuery.optional(),
  dueTo: dateQuery.optional(),
  ...paging,
});

module.exports = {
  TASK_STATUSES,
  createTaskSchema,
  updateTaskSchema,
  statusSchema,
  prioritySchema,
  assignSchema,
  commentSchema,
  listTasksSchema,
  idParamSchema,
};
