from django.urls import path

from .views import admin_check_view, credential_setup_view, login_view, me_view, register_view, registration_options_view, logout_view, refresh_view

urlpatterns = [
    path("login", login_view, name="login"),
    path("refresh", refresh_view, name="refresh"),
    path("register", register_view, name="register"),
    path("registration-options", registration_options_view, name="registration-options"),
    path("logout", logout_view, name="logout"),
    path("me", me_view, name="me"),
    path("admin-check", admin_check_view, name="admin-check"),
    path("credential-setup", credential_setup_view, name="credential-setup"),
]
