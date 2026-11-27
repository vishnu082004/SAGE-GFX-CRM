from django.urls import path

from . import views

urlpatterns = [
    path("roles", views.roles, name="user-roles"),
    path("options", views.user_options, name="user-options"),
    path("registration-requests", views.pending_registrations, name="registration-requests"),
    path("<int:user_id>/registration-approval", views.registration_approval, name="registration-approval"),
    path("", views.users, name="users"),
    path("<int:user_id>/status", views.user_status, name="user-status"),
    path("<int:user_id>/password-reset", views.password_reset, name="user-password-reset"),
    path("<int:user_id>", views.user_detail, name="user-detail"),
]
