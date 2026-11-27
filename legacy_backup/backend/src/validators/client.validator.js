const { z, optionalText, optionalDate, idParamSchema, paging } = require('./common');

const CLIENT_STATUSES = ['active', 'inactive', 'on_hold', 'completed'];
const status = z.enum(CLIENT_STATUSES, {
  errorMap: () => ({ message: `Status must be one of: ${CLIENT_STATUSES.join(', ')}` }),
});

const name = z
  .string({ required_error: 'Client name is required' })
  .trim()
  .min(2, 'Client name must be at least 2 characters')
  .max(150, 'Client name must be at most 150 characters');

const email = z
  .string()
  .trim()
  .toLowerCase()
  .max(150, 'Email must be at most 150 characters')
  .refine((v) => v === '' || z.string().email().safeParse(v).success, 'Enter a valid email address')
  .transform((v) => (v === '' ? null : v))
  .nullable()
  .optional();

const phone = z
  .string()
  .trim()
  .max(20, 'Phone must be at most 20 characters')
  .regex(/^[0-9+()\s-]*$/, 'Phone may only contain digits and + ( ) - characters')
  .transform((v) => (v === '' ? null : v))
  .nullable()
  .optional();

const fields = {
  clientCode: optionalText(20, 'Client code'),
  contactPerson: optionalText(100, 'Contact person'),
  email,
  phone,
  address: optionalText(2000, 'Address'),
  startDate: optionalDate('Start date'),
  notes: optionalText(5000, 'Notes'),
};

const createClientSchema = z.object({ name, status: status.optional(), ...fields });

const updateClientSchema = z
  .object({ name: name.optional(), status: status.optional(), ...fields })
  .refine((d) => Object.keys(d).length > 0, { message: 'Provide at least one field to update' });

const statusSchema = z.object({ status });

const listClientsSchema = z.object({
  search: z.string().trim().max(100).optional(),
  status: status.optional(),
  ...paging,
});

module.exports = {
  CLIENT_STATUSES,
  createClientSchema,
  updateClientSchema,
  statusSchema,
  listClientsSchema,
  idParamSchema,
};
