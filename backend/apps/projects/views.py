from datetime import timedelta

from django.db.models import Count, Q
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.common.models import ActivityLog, Communication, Content, ProjectMember, Task
from .serializers import ProjectCreateSerializer, ProjectListQuerySerializer, ProjectMembersSerializer, ProjectOptionsQuerySerializer, ProjectUpdateSerializer
from .services import _get, create_project, delete_project, list_projects, project_options, serialize_project, set_members, update_project


def _ok(data, message, code=status.HTTP_200_OK):
    return Response({"success": True, "message": message, "data": data}, status=code)


def _admin(request):
    if request.user.role.get("name", "").lower() != "admin":
        raise PermissionDenied("You do not have permission to access this resource")


@api_view(["GET", "POST"])
@permission_classes([IsAuthenticated])
def projects(request):
    if request.method == "POST":
        _admin(request)
        serializer = ProjectCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        project = create_project(serializer.validated_data, request.user)
        return _ok({"project": serialize_project(project)}, "Project created", status.HTTP_201_CREATED)
    serializer = ProjectListQuerySerializer(data=request.query_params)
    serializer.is_valid(raise_exception=True)
    return _ok(list_projects(serializer.validated_data, request.user), "Projects")


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def project_options_view(request):
    serializer = ProjectOptionsQuerySerializer(data=request.query_params)
    serializer.is_valid(raise_exception=True)
    rows = project_options(request.user, serializer.validated_data.get("client_id"))
    return _ok({"projects": [{"id": r["id"], "name": r["name"], "projectCode": r["project_code"], "status": r["status"], "clientId": r["client_id"]} for r in rows]}, "Project options")


@api_view(["GET", "PUT", "DELETE"])
@permission_classes([IsAuthenticated])
def project_detail(request, project_id):
    if request.method == "GET":
        return _ok({"project": serialize_project(_get(project_id, request.user))}, "Project")
    _admin(request)
    if request.method == "PUT":
        serializer = ProjectUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        return _ok({"project": serialize_project(update_project(project_id, serializer.validated_data, request.user))}, "Project updated")
    return _ok(delete_project(project_id, request.user), "Project deleted")


@api_view(["PUT"])
@permission_classes([IsAuthenticated])
def project_members_view(request, project_id):
    _admin(request)
    serializer = ProjectMembersSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    return _ok({"members": set_members(project_id, serializer.validated_data["member_ids"], request.user)}, "Project team updated")


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def project_detail_view(request, project_id):
    project = _get(project_id, request.user)
    team = set_members_read(project_id)
    tasks = Task.objects.filter(project_id=project_id).select_related("assignee", "content").order_by("due_date", "created_at")
    if request.user.role.get("name") != "admin":
        if request.user.role.get("name") == "department_manager":
            dept = (request.user.profile.get("department") or {}).get("id")
            tasks = tasks.filter(department_id=dept) if dept else tasks.none()
        else:
            tasks = tasks.filter(Q(assignee_id=request.user.id) | Q(created_by_id=request.user.id) | Q(project__members__user_id=request.user.id)).distinct()
    status_counts = {item["status"]: item["count"] for item in Task.objects.filter(project_id=project_id).values("status").annotate(count=Count("id"))}
    total = sum(status_counts.values())
    completed, cancelled = status_counts.get("completed", 0), status_counts.get("cancelled", 0)
    task_rows = list(tasks)
    task_values = [{"id": t.id, "taskCode": t.task_code, "title": t.title, "status": t.status, "priority": t.priority, "dueDate": t.due_date.isoformat() if t.due_date else None, "completedAt": t.completed_at.isoformat() if t.completed_at else None, "assignee": {"id": t.assignee_id, "name": t.assignee.name} if t.assignee_id else None, "contentId": t.content_id} for t in task_rows]
    open_rows = [t for t in task_rows if t.status not in ("completed", "cancelled")]
    today = __import__("django.utils.timezone", fromlist=["localdate"]).localdate()
    week_end = today + timedelta(days=7)
    overdue = [t for t in open_rows if t.due_date and t.due_date < today]
    upcoming = [t for t in open_rows if t.due_date and today <= t.due_date <= today.fromordinal(today.toordinal() + 7)]
    communications = [{"id": c.id, "commType": c.comm_type, "message": c.message, "commDate": c.comm_date.isoformat(), "followUpDate": c.follow_up_date.isoformat() if c.follow_up_date else None, "addedBy": {"id": c.added_by_id, "name": c.added_by.name} if c.added_by_id else None} for c in Communication.objects.filter(project_id=project_id).select_related("added_by").order_by("-comm_date")[:10]]
    content_ids = {t.content_id for t in task_rows if t.content_id}
    content = [{"id": c.id, "contentTopic": c.content_topic, "contentType": c.content_type, "status": c.status, "finalDeadline": c.final_deadline.isoformat() if c.final_deadline else None} for c in Content.objects.filter(pk__in=content_ids)]
    activity = []
    if request.user.role.get("name", "").lower() == "admin":
        logs = ActivityLog.objects.filter(Q(entity_type="project", entity_id=project_id) | Q(entity_type="task", entity_id__in=[t.id for t in task_rows])).order_by("-created_at")[:25]
        activity = [{"id": log.id, "action": log.action, "entityType": log.entity_type, "entityId": log.entity_id, "description": log.description, "createdAt": log.created_at.isoformat()} for log in logs]
    compact_tasks = [{k: v for k, v in row.items() if k in ("id", "taskCode", "title", "status", "priority", "dueDate", "completedAt", "assignee", "contentId")} for row in task_values]
    return _ok({"project": serialize_project(project), "team": team, "tasks": compact_tasks, "content": content, "progress": {"totalTasks": total, "completedTasks": completed, "cancelledTasks": cancelled, "openTasks": total - cancelled - completed, "percent": round(completed / (total - cancelled) * 100) if total > cancelled else 0, "tasksByStatus": status_counts}, "deadlines": {"startDate": project.start_date.isoformat() if project.start_date else None, "endDate": project.end_date.isoformat() if project.end_date else None, "daysRemaining": (project.end_date - today).days if project.end_date else None, "isOverdue": bool(project.end_date and project.end_date < today and project.status in ("not_started", "in_progress", "pending_approval", "revision_required", "on_hold")), "overdueTaskCount": len(overdue), "overdueTasks": [t for t in task_values if t["dueDate"] and t["status"] not in ("completed", "cancelled") and t["dueDate"] < today.isoformat()][:10], "upcomingTasks": [t for t in task_values if t["dueDate"] and t["status"] not in ("completed", "cancelled") and today.isoformat() <= t["dueDate"] <= week_end.isoformat()][:10]}, "communications": communications, "activity": activity}, "Project detail")


def set_members_read(project_id):
    rows = ProjectMember.objects.filter(project_id=project_id).select_related("user", "user__department").order_by("assigned_at")
    return [{"id": r.id, "roleInProject": r.role_in_project, "assignedAt": r.assigned_at.isoformat(), "user": {"id": r.user_id, "name": r.user.name, "designation": r.user.designation, "status": r.user.status, "department": {"id": r.user.department_id, "name": r.user.department.name} if r.user.department_id else None}} for r in rows]
