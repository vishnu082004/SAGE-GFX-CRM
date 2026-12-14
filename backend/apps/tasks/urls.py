from django.urls import path

from . import views

urlpatterns = [
    path("daily-smm", views.daily_smm_clients, name="daily-smm-clients"),
    path("daily-smm/<int:client_id>", views.daily_smm_checklist, name="daily-smm-checklist"),
    path("", views.tasks, name="tasks"),
    path("<int:task_id>/comments", views.task_comments, name="task-comments"),
    path("<int:task_id>/history", views.task_history, name="task-history"),
    path("<int:task_id>/status", views.task_status, name="task-status"),
    path("<int:task_id>/priority", views.task_priority, name="task-priority"),
    path("<int:task_id>/assign", views.task_assign, name="task-assign"),
    path("<int:task_id>", views.task_detail, name="task-detail"),
]
