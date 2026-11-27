const { z } = require('zod');

/** Empty strings from untouched form fields mean "not set" (NULL), not "". */
const optionalText = (max, label) =>
  z
    .string()
    .trim()
    .max(max, `${label} must be at most ${max} characters`)
    .transform((v) => (v === '' ? null : v))
    .nullable()
    .optional();

/** YYYY-MM-DD (or full ISO) -> Date at UTC midnight; '' -> null. */
const optionalDate = (label) =>
  z
    .string()
    .trim()
    .refine((v) => v === '' || /^\d{4}-\d{2}-\d{2}/.test(v), `${label} must be a valid date`)
    .refine((v) => v === '' || !Number.isNaN(Date.parse(v)), `${label} must be a valid date`)
    .transform((v) => (v === '' ? null : new Date(`${v.slice(0, 10)}T00:00:00.000Z`)))
    .nullable()
    .optional();

const optionalId = z.coerce.number().int().positive().max(2147483647).nullable().optional();

/** Accepts "", null, or a positive id; normalises "" to null. */
const nullableIdInput = z.preprocess(
  (v) => (v === '' ? null : v),
  z.coerce.number().int().positive().max(2147483647).nullable().optional()
);

const idParamSchema = z.object({
  id: z.coerce.number().int().positive('Invalid id').max(2147483647, 'Invalid id'),
});

const paging = {
  page: z.coerce.number().int().positive().max(2147483647).optional(),
  limit: z.coerce.number().int().positive().max(100).optional(),
  sortBy: z.string().trim().max(30).optional(),
  sortDir: z.enum(['asc', 'desc']).optional(),
};

const PRIORITIES = ['low', 'medium', 'high', 'urgent'];

module.exports = {
  z,
  optionalText,
  optionalDate,
  optionalId,
  nullableIdInput,
  idParamSchema,
  paging,
  PRIORITIES,
};
