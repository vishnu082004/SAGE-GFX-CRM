from django.http import JsonResponse
from django.urls import include, path, re_path

from .views import health

def api_not_found(request, path=""):
    clean_path = request.path[:200]
    return JsonResponse({
        "success": False,
        "message": f"Route not found: {request.method} {clean_path}",
        "data": None,
    }, status=404)


urlpatterns = [
    path("health", health, name="health"),
    path("health/", health, name="health-slash"),
]
urlpatterns += [path("auth/", include("apps.authentication.urls"))]
urlpatterns += [re_path(r"^clients/?", include("apps.clients.urls"))]
urlpatterns += [re_path(r"^leads/?", include("apps.leads.urls"))]
urlpatterns += [re_path(r"^departments/?", include("apps.departments.urls"))]
urlpatterns += [re_path(r"^users/?", include("apps.users.urls"))]
urlpatterns += [re_path(r"^projects/?", include("apps.projects.urls"))]
urlpatterns += [re_path(r"^tasks/?", include("apps.tasks.urls"))]
urlpatterns += [re_path(r"^attendance/?", include("apps.attendance.urls"))]
urlpatterns += [re_path(r"^content/?", include("apps.content.urls"))]
urlpatterns += [re_path(r"^dashboard/?", include("apps.dashboard.urls"))]
urlpatterns += [re_path(r"^reports/?", include("apps.reports.urls"))]
urlpatterns += [re_path(r"^communications/?", include("apps.communications.urls"))]
urlpatterns += [re_path(r"^notifications/?", include("apps.notifications.urls"))]
urlpatterns += [re_path(r"^activity-logs/?", include("apps.activity.urls"))]
urlpatterns += [re_path(r"^search/?", include("apps.search.urls"))]
urlpatterns += [re_path(r"^.*$", api_not_found)]
