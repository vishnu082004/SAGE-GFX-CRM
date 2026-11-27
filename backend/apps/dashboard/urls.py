from django.urls import path

from . import views

urlpatterns = [
    path("me", views.dashboard_me, name="dashboard-me"),
    path("admin", views.dashboard_admin, name="dashboard-admin"),
]
