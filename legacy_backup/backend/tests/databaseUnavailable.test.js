const assert = require('node:assert/strict');
const { errorHandler } = require('../src/middleware/errorHandler');

function captureResponse() {
  return {
    statusCode: null,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

const previousConsoleError = console.error;
console.error = () => {};
try {
  const error = new Error('private MySQL credential details');
  error.name = 'PrismaClientInitializationError';
  const response = captureResponse();
  errorHandler(error, { method: 'POST', originalUrl: '/api/auth/login' }, response, () => {});

  assert.equal(response.statusCode, 503);
  assert.deepEqual(response.body, {
    success: false,
    message: 'The CRM database is unavailable. Check the backend database connection and credentials.',
    code: 'DATABASE_UNAVAILABLE',
    data: null,
  });
  assert.equal(JSON.stringify(response.body).includes('private MySQL credential details'), false);
} finally {
  console.error = previousConsoleError;
}

console.log('Database unavailable error handling passed.');
