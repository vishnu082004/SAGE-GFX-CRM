from django.urls import path

from . import views

urlpatterns = [
    path("", views.clients, name="clients"),
    path("assigned", views.assigned_clients, name="assigned-clients"),
    path("editor-options", views.client_editor_options, name="client-editor-options"),
    path("options", views.client_options, name="client-options"),
    path("services", views.service_options, name="client-service-options"),
    path("<int:client_id>/overview", views.client_overview, name="client-overview"),
    path("<int:client_id>/status", views.client_status, name="client-status"),
    path("<int:client_id>", views.client_detail, name="client-detail"),
]
