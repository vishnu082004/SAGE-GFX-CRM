from django.urls import path

from . import views

urlpatterns = [
    path("me/today", views.attendance_me_today, name="attendance-me-today"),
    path("me", views.attendance_me_month, name="attendance-me-month"),
    path("daily", views.attendance_daily, name="attendance-daily"),
    path("monthly", views.attendance_monthly, name="attendance-monthly"),
    path("users/<int:user_id>", views.attendance_user, name="attendance-user"),
    path("sessions", views.attendance_sessions, name="attendance-sessions"),
    path("sessions/<int:session_id>", views.attendance_correct, name="attendance-correct"),
]
