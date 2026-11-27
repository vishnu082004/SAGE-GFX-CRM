from django.urls import path

from . import views

urlpatterns = [
    path("options", views.activity_options, name="activity-options"),
    path("", views.activity_list, name="activity-list"),
    path("<int:log_id>", views.activity_detail, name="activity-detail"),
]
