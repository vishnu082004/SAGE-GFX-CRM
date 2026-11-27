const ApiError = require('../utils/ApiError');

/**
 * Validates and REPLACES the given request section with the parsed result, so
 * handlers only ever see coerced, stripped, known-good fields — extra keys a
 * caller tried to smuggle in never reach a service.
 */
function validate(schema, source = 'body') {
  return function validateMiddleware(req, res, next) {
    const result = schema.safeParse(req[source]);

    if (!result.success) {
      const message = result.error.issues
        .map((issue) => {
          const path = issue.path.join('.');
          return path ? `${path}: ${issue.message}` : issue.message;
        })
        .join('; ');

      return next(ApiError.badRequest(message, 'VALIDATION_ERROR'));
    }

    req[source] = result.data;
    return next();
  };
}

module.exports = validate;
