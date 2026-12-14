from django.urls import path

from . import views

urlpatterns = [
    path("", views.projects, name="projects"),
    path("options", views.project_options_view, name="project-options"),
    path("<int:project_id>/detail", views.project_detail_view, name="project-detail-view"),
    path("<int:project_id>/milestones", views.project_milestones_view, name="project-milestones"),
    path("<int:project_id>/milestones/<int:milestone_id>", views.project_milestone_detail_view, name="project-milestone-detail"),
    path("<int:project_id>/members", views.project_members_view, name="project-members"),
    path("<int:project_id>", views.project_detail, name="project-detail"),
]
