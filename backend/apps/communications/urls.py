from django.urls import path

from . import views

urlpatterns = [
    path("", views.communications, name="communications"),
    path("<int:communication_id>", views.communication_detail, name="communication-detail"),
]
