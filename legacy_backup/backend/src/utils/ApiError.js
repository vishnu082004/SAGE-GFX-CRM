/**
 * Errors thrown deliberately by services/middleware. Anything that is NOT an
 * ApiError reaching the error handler is treated as an unexpected 500 and has
 * its message hidden in production.
 */
class ApiError extends Error {
  constructor(status, message, code = undefined) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.expected = true;
    if (code) this.code = code;
  }

  static badRequest(message = 'Bad request', code) {
    return new ApiError(400, message, code);
  }

  static unauthorized(message = 'Authentication required', code) {
    return new ApiError(401, message, code);
  }

  static forbidden(message = 'You do not have permission to perform this action', code) {
    return new ApiError(403, message, code);
  }

  static notFound(message = 'Resource not found', code) {
    return new ApiError(404, message, code);
  }

  static conflict(message = 'This action conflicts with existing data', code) {
    return new ApiError(409, message, code);
  }

  static serviceUnavailable(message = 'Service unavailable', code) {
    return new ApiError(503, message, code);
  }

  static tooManyRequests(message = 'Too many requests', code) {
    return new ApiError(429, message, code);
  }
}

module.exports = ApiError;
