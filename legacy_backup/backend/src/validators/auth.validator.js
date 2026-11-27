const { z } = require('zod');

const loginSchema = z.object({
  // Accepts either a username or an email — the service resolves which.
  identifier: z
    .string({ required_error: 'Username or email is required' })
    .trim()
    .min(1, 'Username or email is required')
    .max(150, 'Username or email is too long'),
  password: z
    .string({ required_error: 'Password is required' })
    .min(1, 'Password is required')
    .max(200, 'Password is too long'),
});

module.exports = { loginSchema };
