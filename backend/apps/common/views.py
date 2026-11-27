import logging

from django.conf import settings
from django.db import DatabaseError, connection
from django.core.exceptions import ImproperlyConfigured
from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

logger = logging.getLogger("django.request")


@api_view(["GET"])
@authentication_classes([])
@permission_classes([AllowAny])
def health(request):
    database = "disconnected"
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
            cursor.fetchone()
        database = "connected"
    except (DatabaseError, ImproperlyConfigured, RuntimeError) as exc:
        target = connection.settings_dict
        logger.error(
            "Health-check database target: backend=%s host=%s port=%s database=%s",
            target.get("ENGINE", "unknown"),
            target.get("HOST") or "(not configured)",
            target.get("PORT") or "(not configured)",
            target.get("NAME") or "(not configured)",
        )
        if settings.DEBUG:
            logger.exception("Database check failed in /api/health")
        else:
            logger.error("Database check failed in /api/health: %s", type(exc).__name__)

    database_connected = database == "connected"
    return Response({
        "status": "ok" if database_connected else "degraded",
        "service": "django",
        "success": database_connected,
        "message": "SAGE CRM API and database are available" if database_connected else "SAGE CRM API is running but the database is unavailable",
        "data": {
            "api": "ok",
            "database": database,
            "timestamp": timezone.now().isoformat(),
        },
    }, status=status.HTTP_200_OK if database_connected else status.HTTP_503_SERVICE_UNAVAILABLE)
