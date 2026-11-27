from django.urls import path

from . import views

urlpatterns = [
    path("", views.notifications, name="notifications"),
    path("unread-count", views.unread, name="notification-unread-count"),
    path("read-all", views.read_all, name="notification-read-all"),
    path("<int:notification_id>/read", views.read_one, name="notification-read"),
    path("<int:notification_id>/unread", views.unread_one, name="notification-unread"),
]
