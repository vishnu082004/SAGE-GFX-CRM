from django.urls import path

from . import views

urlpatterns = [
    path("", views.tasks, name="tasks"),
    path("<int:task_id>/comments", views.task_comments, name="task-comments"),
    path("<int:task_id>/history", views.task_history, name="task-history"),
    path("<int:task_id>/status", views.task_status, name="task-status"),
    path("<int:task_id>/priority", views.task_priority, name="task-priority"),
    path("<int:task_id>/assign", views.task_assign, name="task-assign"),
    path("<int:task_id>", views.task_detail, name="task-detail"),
]
