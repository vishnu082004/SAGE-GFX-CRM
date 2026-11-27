import logging

from django.conf import settings
from django.core.exceptions import ImproperlyConfigured
from django.db import DatabaseError, connection
from rest_framework import status
from rest_framework.exceptions import APIException, NotFound, ParseError, PermissionDenied, ValidationError
from rest_framework.response import Response
from rest_framework.views import exception_handler

logger = logging.getLogger("django.request")


def api_exception_handler(exc, context):
    if isinstance(exc, (DatabaseError, ImproperlyConfigured)):
        request = context.get("request")
        target = connection.settings_dict
        logger.error(
            "Database target: backend=%s host=%s port=%s database=%s",
            target.get("ENGINE", "unknown"),
            target.get("HOST") or "(not configured)",
            target.get("PORT") or "(not configured)",
            target.get("NAME") or "(not configured)",
        )
        location = "%s %s" % (
            getattr(request, "method", "unknown"),
            getattr(request, "path", "unknown"),
        )
        if settings.DEBUG:
            logger.exception("Database exception while handling %s", location)
        else:
            logger.error("Database exception while handling %s: %s", location, type(exc).__name__)

        missing_url = target.get("ENGINE", "").endswith(".dummy")
        message = (
            "DATABASE_URL is empty. Set it to the existing development MySQL database."
            if missing_url
            else "The database is unavailable. Check the configured development database connection."
        )
        return Response(
            {
                "success": False,
                "message": message,
                "data": None,
                "code": "DATABASE_URL_MISSING" if missing_url else "DATABASE_UNAVAILABLE",
            },
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )

    response = exception_handler(exc, context)
    if response is None:
        request = context.get("request")
        logger.exception("Unhandled API exception", exc_info=exc, extra={"path": getattr(request, "path", "")})
        return Response(
            {"success": False, "message": "Internal server error", "data": None},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )

    if isinstance(exc, ValidationError):
        message = "The request could not be processed"
    elif isinstance(exc, ParseError):
        message = "Request body is not valid JSON"
    elif isinstance(exc, NotFound):
        message = "The requested resource was not found"
    elif isinstance(exc, PermissionDenied):
        message = str(exc.detail)
    elif isinstance(exc, APIException):
        message = str(exc.detail)
    else:
        message = "The request could not be processed"

    if isinstance(exc, ValidationError):
        code = "VALIDATION_ERROR"
    else:
        try:
            code = exc.get_codes()
        except AttributeError:
            code = getattr(exc, "default_code", None)
    if isinstance(code, dict):
        code = "VALIDATION_ERROR"
    response.data = {"success": False, "message": message, "data": None}
    if code:
        response.data["code"] = str(code).upper()
    return response
