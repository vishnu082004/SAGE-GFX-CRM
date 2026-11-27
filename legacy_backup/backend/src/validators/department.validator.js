const { z } = require('zod');
const { DEPARTMENTS } = require('../constants/departments');

const name = z.preprocess(
  (value) => typeof value === 'string' ? value.trim() : value,
  z.enum(DEPARTMENTS, { required_error: 'Choose one of the five supported departments' })
);

const description = z
  .string()
  .trim()
  .max(255, 'Description must be at most 255 characters')
  // An empty box in the UI means "no description", which is NULL in the
  // database — not an empty string.
  .transform((v) => (v === '' ? null : v))
  .nullable()
  .optional();

const createDepartmentSchema = z.object({ name, description });

const updateDepartmentSchema = z
  .object({ name: name.optional(), description })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Provide at least one field to update',
  });

const listDepartmentsSchema = z.object({
  search: z.string().trim().max(100).optional(),
});

const idParamSchema = z.object({
  id: z.coerce.number().int().positive('Invalid id').max(2147483647, 'Invalid id'),
});

module.exports = {
  createDepartmentSchema,
  updateDepartmentSchema,
  listDepartmentsSchema,
  idParamSchema,
};
