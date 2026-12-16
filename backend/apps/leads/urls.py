from django.urls import path
from . import views

urlpatterns = [
    path("", views.leads, name="leads"),
    path("proposals/<int:proposal_id>/status", views.lead_proposal_status, name="lead-proposal-status"),
    path("proposals/<int:proposal_id>/agreement", views.lead_proposal_agreement, name="lead-proposal-agreement"),
    path("<int:lead_id>/proposals", views.lead_proposals, name="lead-proposals"),
    path("<int:lead_id>", views.lead_detail, name="lead-detail"),
]
