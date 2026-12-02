from django.urls import path
from . import views

urlpatterns = [path("", views.leads, name="leads"), path("<int:lead_id>", views.lead_detail, name="lead-detail")]
