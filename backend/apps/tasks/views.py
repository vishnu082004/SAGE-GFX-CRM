from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .serializers import (
    DailyChecklistWriteSerializer,
    TaskAssignSerializer,
    TaskCommentSerializer,
    TaskCreateSerializer,
    TaskListQuerySerializer,
    TaskPrioritySerializer,
    TaskStatusSerializer,
    TaskUpdateSerializer,
)
from .services import add_comment, assign_task, change_priority, change_status, comments, create_task, detail, delete_task, history, list_tasks, serialize_task, update_task
from .daily_smm import checklist_detail, list_clients, save_checklist


def _ok(data, message, code=status.HTTP_200_OK):
    return Response({"success": True, "message": message, "data": data}, status=code)


def _admin(request):
    if request.user.role.get("name", "").lower() != "admin":
        raise PermissionDenied("You do not have permission to access this resource")


def _admin_or_manager(request):
    if request.user.role.get("name", "").lower() not in ("admin", "department_manager"):
        raise PermissionDenied("You do not have permission to access this resource")


def _can_create_task(request):
    role = request.user.role.get("name", "").lower()
    dept = ((request.user.profile.get("department") or {}).get("name") or "").strip().lower()
    if role not in ("admin", "department_manager") and dept != "smm":
        raise PermissionDenied("You do not have permission to access this resource")


@api_view(["GET", "POST"])
@permission_classes([IsAuthenticated])
def tasks(request):
    if request.method == "GET":
        serializer = TaskListQuerySerializer(data=request.query_params)
        serializer.is_valid(raise_exception=True)
        return _ok(list_tasks(serializer.validated_data, request.user), "Tasks")
    _can_create_task(request)
    serializer = TaskCreateSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    return _ok({"task": serialize_task(create_task(serializer.validated_data, request.user))}, "Task created", status.HTTP_201_CREATED)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def daily_smm_clients(request):
    return _ok(list_clients(request.user, request.query_params.get("date")), "Daily SMM client checklists")


@api_view(["GET", "PUT"])
@permission_classes([IsAuthenticated])
def daily_smm_checklist(request, client_id):
    if request.method == "GET":
        return _ok(checklist_detail(client_id, request.user, request.query_params.get("date")), "Daily SMM checklist")
    serializer = DailyChecklistWriteSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    data = serializer.validated_data
    return _ok(save_checklist(client_id, data["date"], data["items"], request.user), "Daily SMM update saved")


@api_view(["GET", "PUT", "DELETE"])
@permission_classes([IsAuthenticated])
def task_detail(request, task_id):
    if request.method == "GET":
        return _ok(detail(task_id, request.user), "Task")
    if request.method == "DELETE":
        _admin(request)
        return _ok(delete_task(task_id, request.user), "Task deleted")
    serializer = TaskUpdateSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    return _ok({"task": serialize_task(update_task(task_id, serializer.validated_data, request.user))}, "Task updated")


@api_view(["PATCH"])
@permission_classes([IsAuthenticated])
def task_status(request, task_id):
    serializer = TaskStatusSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    return _ok({"task": serialize_task(change_status(task_id, serializer.validated_data["status"], request.user))}, "Task status updated")


@api_view(["PATCH"])
@permission_classes([IsAuthenticated])
def task_priority(request, task_id):
    serializer = TaskPrioritySerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    return _ok({"task": serialize_task(change_priority(task_id, serializer.validated_data["priority"], request.user))}, "Task priority updated")


@api_view(["PATCH"])
@permission_classes([IsAuthenticated])
def task_assign(request, task_id):
    serializer = TaskAssignSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    task = assign_task(task_id, serializer.validated_data["assignee_id"], request.user)
    message = f"Task assigned to {task.assignee.name}" if task.assignee_id else "Task unassigned"
    return _ok({"task": serialize_task(task)}, message)


@api_view(["GET", "POST"])
@permission_classes([IsAuthenticated])
def task_comments(request, task_id):
    if request.method == "GET":
        return _ok({"comments": comments(task_id, request.user)}, "Comments")
    serializer = TaskCommentSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    return _ok({"comment": add_comment(task_id, serializer.validated_data["comment"], request.user)}, "Comment added", status.HTTP_201_CREATED)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def task_history(request, task_id):
    return _ok({"history": history(task_id, request.user)}, "Task history")
