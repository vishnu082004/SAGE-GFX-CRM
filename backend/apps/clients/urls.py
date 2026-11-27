from django.urls import path

from . import views

urlpatterns = [
    path("", views.clients, name="clients"),
    path("options", views.client_options, name="client-options"),
    path("<int:client_id>/overview", views.client_overview, name="client-overview"),
    path("<int:client_id>/status", views.client_status, name="client-status"),
    path("<int:client_id>", views.client_detail, name="client-detail"),
]
