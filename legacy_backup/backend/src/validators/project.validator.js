const { z, optionalText, optionalDate, nullableIdInput, idParamSchema, paging, PRIORITIES } = require('./common');

const PROJECT_STATUSES = [
  'not_started',
  'in_progress',
  'pending_approval',
  'revision_required',
  'completed',
  'on_hold',
  'cancelled',
];

const status = z.enum(PROJECT_STATUSES, {
  errorMap: () => ({ message: `Status must be one of: ${PROJECT_STATUSES.join(', ')}` }),
});
const priority = z.enum(PRIORITIES, {
  errorMap: () => ({ message: `Priority must be one of: ${PRIORITIES.join(', ')}` }),
});

const name = z
  .string({ required_error: 'Project name is required' })
  .trim()
  .min(2, 'Project name must be at least 2 characters')
  .max(150, 'Project name must be at most 150 characters');

const clientId = z.coerce
  .number({ required_error: 'Client is required', invalid_type_error: 'Client is required' })
  .int()
  .positive('Client is required').max(2147483647, 'Invalid id');

const memberIds = z
  .array(z.coerce.number().int().positive().max(2147483647), { invalid_type_error: 'memberIds must be an array' })
  .max(100, 'A project can have at most 100 members');

const fields = {
  projectCode: optionalText(20, 'Project code'),
  departmentId: nullableIdInput,
  startDate: optionalDate('Start date'),
  endDate: optionalDate('End date'),
  priority: priority.optional(),
  status: status.optional(),
  description: optionalText(10000, 'Description'),
  notes: optionalText(10000, 'Notes'),
  memberIds: memberIds.optional(),
};

const createProjectSchema = z.object({ name, clientId, ...fields });

const updateProjectSchema = z
  .object({ name: name.optional(), clientId: clientId.optional(), ...fields })
  .refine((d) => Object.keys(d).length > 0, { message: 'Provide at least one field to update' });

const membersSchema = z.object({ memberIds });

const listProjectsSchema = z.object({
  search: z.string().trim().max(100).optional(),
  status: status.optional(),
  priority: priority.optional(),
  clientId: z.coerce.number().int().positive().max(2147483647).optional(),
  departmentId: z.coerce.number().int().positive().max(2147483647).optional(),
  memberId: z.coerce.number().int().positive().max(2147483647).optional(),
  overdue: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  ...paging,
});

const optionsSchema = z.object({
  clientId: z.coerce.number().int().positive().max(2147483647).optional(),
});

module.exports = {
  PROJECT_STATUSES,
  createProjectSchema,
  updateProjectSchema,
  membersSchema,
  listProjectsSchema,
  optionsSchema,
  idParamSchema,
};
