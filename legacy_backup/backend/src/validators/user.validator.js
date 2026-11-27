const { z } = require('zod');

// Empty strings from an untouched form field mean "not set" (NULL), not "".
const optionalText = (max, label) =>
  z
    .string()
    .trim()
    .max(max, `${label} must be at most ${max} characters`)
    .transform((v) => (v === '' ? null : v))
    .nullable()
    .optional();

const name = z
  .string({ required_error: 'Name is required' })
  .trim()
  .min(2, 'Name must be at least 2 characters')
  .max(100, 'Name must be at most 100 characters');

const username = z
  .string({ required_error: 'Username is required' })
  .trim()
  .min(3, 'Username must be at least 3 characters')
  .max(50, 'Username must be at most 50 characters')
  .regex(
    /^[a-zA-Z0-9._-]+$/,
    'Username may only contain letters, numbers, dots, underscores and hyphens'
  );

const email = z
  .string({ required_error: 'Email is required' })
  .trim()
  .toLowerCase()
  .email('Enter a valid email address')
  .max(150, 'Email must be at most 150 characters');

// bcrypt only uses the first 72 bytes of a password, so anything longer would
// silently accept other passwords sharing that prefix. Refused instead.
const password = z
  .string({ required_error: 'Password is required' })
  .min(8, 'Password must be at least 8 characters')
  .max(72, 'Password must be at most 72 characters')
  .refine((v) => Buffer.byteLength(v, 'utf8') <= 72, 'Password is too long (72 bytes at most)');

const mobile = z
  .string()
  .trim()
  .max(20, 'Mobile must be at most 20 characters')
  .regex(/^[0-9+()\s-]*$/, 'Mobile may only contain digits and + ( ) - characters')
  .transform((v) => (v === '' ? null : v))
  .nullable()
  .optional();

/**
 * Stored as a string path/URL. There is no file upload yet (no multer), so this
 * accepts an http(s) URL or a server-relative path and rejects anything else —
 * notably `javascript:` and `data:`, which would otherwise be rendered straight
 * into an <img src> in the admin UI.
 */
const profileImage = z
  .string()
  .trim()
  .max(255, 'Profile image path must be at most 255 characters')
  .refine(
    (v) => v === '' || /^https?:\/\//i.test(v) || v.startsWith('/'),
    'Profile image must be an http(s) URL or a path starting with /'
  )
  .transform((v) => (v === '' ? null : v))
  .nullable()
  .optional();

// Accepts YYYY-MM-DD from a date input, or a full ISO timestamp.
const joiningDate = z
  .string()
  .trim()
  .refine((v) => v === '' || !Number.isNaN(Date.parse(v)), 'Enter a valid joining date')
  .transform((v) => (v === '' ? null : new Date(v)))
  .nullable()
  .optional();

const status = z.enum(['active', 'inactive'], {
  errorMap: () => ({ message: 'Status must be either active or inactive' }),
});

const id = (label) =>
  z.coerce
    .number({ invalid_type_error: `${label} must be a number` })
    .int()
    .positive(`${label} is required`).max(2147483647, 'Invalid id');

const createUserSchema = z.object({
  name,
  username,
  email,
  password,
  roleId: id('Role'),
  departmentId: z.coerce.number().int().positive().max(2147483647).nullable().optional(),
  mobile,
  designation: optionalText(100, 'Designation'),
  employeeCode: optionalText(20, 'Employee code'),
  profileImage,
  joiningDate,
  status: status.optional(),
});

const inviteUserSchema = z.object({
  name,
  email,
  roleId: id('Role'),
  departmentId: z.coerce.number().int().positive().max(2147483647).nullable().optional(),
  designation: optionalText(100, 'Designation'),
  employeeCode: optionalText(20, 'Employee code'),
});

const credentialSchema = z.object({
  token: z.string().min(32).max(256),
  password: password,
  purpose: z.enum(['invitation', 'password_reset']),
});

const updateUserSchema = z
  .object({
    name: name.optional(),
    username: username.optional(),
    email: email.optional(),
    roleId: id('Role').optional(),
    departmentId: z.coerce.number().int().positive().max(2147483647).nullable().optional(),
    mobile,
    designation: optionalText(100, 'Designation'),
    employeeCode: optionalText(20, 'Employee code'),
    profileImage,
    joiningDate,
    status: status.optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Provide at least one field to update',
  });

const statusSchema = z.object({ status });

const listUsersSchema = z.object({
  search: z.string().trim().max(100).optional(),
  // "none" is a meaningful filter: employees with no department assigned.
  departmentId: z
    .union([z.literal('none'), z.coerce.number().int().positive().max(2147483647)])
    .optional(),
  roleId: z.coerce.number().int().positive().max(2147483647).optional(),
  status: status.optional(),
  page: z.coerce.number().int().positive().max(2147483647).optional(),
  limit: z.coerce.number().int().positive().max(100).optional(),
  sortBy: z.string().trim().max(30).optional(),
  sortDir: z.enum(['asc', 'desc']).optional(),
});

const idParamSchema = z.object({
  id: z.coerce.number().int().positive('Invalid id').max(2147483647, 'Invalid id'),
});

module.exports = {
  createUserSchema,
  inviteUserSchema,
  credentialSchema,
  updateUserSchema,
  statusSchema,
  listUsersSchema,
  idParamSchema,
};
