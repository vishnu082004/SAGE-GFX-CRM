import os
from django.urls import include, path
from django.http import JsonResponse
from django.conf import settings


def api_root(_request):
    return JsonResponse({
        "service": "Sage GFX CRM Django API",
        "status": "ok",
        "health": "/api/health",
    })


urlpatterns = [
    path("", api_root, name="api-root"),
    path("api/", include("apps.common.urls")),
]

if settings.HAS_SPECTACULAR and (settings.DEBUG or os.environ.get("ENABLE_API_DOCS", "false").lower() == "true"):
    from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView
    from rest_framework.permissions import IsAuthenticated
    from apps.authentication.permissions import IsAdminRole

    urlpatterns += [
        path("api/schema/", SpectacularAPIView.as_view(permission_classes=[IsAuthenticated, IsAdminRole]), name="openapi-schema"),
        path("docs/", SpectacularSwaggerView.as_view(url_name="openapi-schema", permission_classes=[IsAuthenticated, IsAdminRole]), name="swagger-ui"),
    ]
