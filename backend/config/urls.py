from django.urls import include, path
from django.http import JsonResponse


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
