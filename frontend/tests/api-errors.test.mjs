import assert from 'node:assert/strict';
import { apiErrorMessage } from '../src/services/api.js';

const error = {
  response: {
    status: 400,
    data: {
      message: 'The request could not be processed',
      errors: { email: ['This email is already registered. Use a different email or sign in.'] },
    },
  },
};

assert.equal(apiErrorMessage(error), 'Email: This email is already registered. Use a different email or sign in.');
console.log('PASS - validation errors show the specific field and reason');
