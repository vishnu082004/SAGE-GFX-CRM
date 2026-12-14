from django.urls import path

from . import views

urlpatterns = [
    path("me", views.dashboard_me, name="dashboard-me"),
    path("smm", views.dashboard_smm, name="dashboard-smm"),
    path("video-editor", views.dashboard_video_editor, name="dashboard-video-editor"),
    path("sophia", views.dashboard_smm, name="dashboard-sophia"),
    path("admin/smm", views.dashboard_admin_smm, name="dashboard-admin-smm"),
    path("admin", views.dashboard_admin, name="dashboard-admin"),
]
