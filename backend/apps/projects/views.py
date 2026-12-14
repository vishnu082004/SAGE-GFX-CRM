from datetime import timedelta

from django.db.models import Count, Q
from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import NotFound, PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.clients.services import is_video_editor
from apps.common.models import ActivityLog, Communication, Content, ProjectMember, ProjectMilestone, Task
from .serializers import MilestoneSerializer, ProjectCreateSerializer, ProjectListQuerySerializer, ProjectMembersSerializer, ProjectOptionsQuerySerializer, ProjectUpdateSerializer
from .services import _get, create_project, delete_project, list_projects, project_options, serialize_project, set_members, update_project


def _ok(data, message, code=status.HTTP_200_OK):
    return Response({"success": True, "message": message, "data": data}, status=code)


def _admin(request):
    if request.user.role.get("name", "").lower() != "admin":
        raise PermissionDenied("You do not have permission to access this resource")


def _can_manage_smm_project(request, department_id=None, existing_project=None, *, require_department=False):
    role = request.user.role.get("name", "").lower()
    if role == "admin":
        return
    dept_name = ((request.user.profile.get("department") or {}).get("name") or "").strip().lower()
    if dept_name != "smm":
        raise PermissionDenied("You do not have permission to access this resource")
    from apps.common.models import Department
    smm_dept_id = Department.objects.filter(name__iexact="SMM").values_list("id", flat=True).first()
    if existing_project and existing_project.department_id != smm_dept_id:
        raise PermissionDenied("SMM users can only modify SMM projects")
    if require_department and department_id is None:
        raise PermissionDenied("SMM users must keep projects inside the SMM department")
    if department_id is not None and department_id != smm_dept_id:
        raise PermissionDenied("SMM users can only manage projects in the SMM department")


@api_view(["GET", "POST"])
@permission_classes([IsAuthenticated])
def projects(request):
    if request.method == "POST":
        _can_manage_smm_project(request)
        serializer = ProjectCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        _can_manage_smm_project(request, serializer.validated_data.get("department_id"), require_department=True)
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
    if request.method == "PUT":
        existing = _get(project_id, request.user)
        _can_manage_smm_project(request, existing_project=existing)
        serializer = ProjectUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        if "department_id" in serializer.validated_data:
            _can_manage_smm_project(request, serializer.validated_data.get("department_id"), existing, require_department=True)
        return _ok({"project": serialize_project(update_project(project_id, serializer.validated_data, request.user))}, "Project updated")
    _admin(request)
    return _ok(delete_project(project_id, request.user), "Project deleted")


@api_view(["PUT"])
@permission_classes([IsAuthenticated])
def project_members_view(request, project_id):
    _admin(request)
    serializer = ProjectMembersSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    return _ok({"members": set_members(project_id, serializer.validated_data["member_ids"], request.user)}, "Project team updated")


@api_view(["GET", "POST"])
@permission_classes([IsAuthenticated])
def project_milestones_view(request, project_id):
    _get(project_id, request.user)
    if request.method == "GET":
        rows = ProjectMilestone.objects.filter(project_id=project_id).order_by("position", "due_date", "id")
        return _ok({"milestones": [serialize_milestone(m) for m in rows]}, "Project milestones")
    _admin(request)
    serializer = MilestoneSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    values = serializer.validated_data
    now = timezone.now()
    row = ProjectMilestone.objects.create(project_id=project_id, title=values["title"], due_date=values.get("due_date"), notes=values.get("notes"), status=values.get("status", "pending"), created_by_id=request.user.id, created_at=now, updated_at=now)
    return _ok({"milestone": serialize_milestone(row)}, "Milestone created", status.HTTP_201_CREATED)


@api_view(["PATCH", "DELETE"])
@permission_classes([IsAuthenticated])
def project_milestone_detail_view(request, project_id, milestone_id):
    _admin(request)
    _get(project_id, request.user)
    try:
        row = ProjectMilestone.objects.get(pk=milestone_id, project_id=project_id)
    except ProjectMilestone.DoesNotExist as exc:
        raise NotFound("Milestone not found") from exc
    if request.method == "DELETE":
        row.delete()
        return _ok({"id": milestone_id}, "Milestone deleted")
    serializer = MilestoneSerializer(data=request.data, partial=True)
    serializer.is_valid(raise_exception=True)
    for key, value in serializer.validated_data.items():
        setattr(row, key, value)
    if row.status == "completed" and row.completed_at is None:
        row.completed_at = timezone.now()
    elif row.status != "completed":
        row.completed_at = None
    row.updated_at = timezone.now()
    row.save()
    return _ok({"milestone": serialize_milestone(row)}, "Milestone updated")


def serialize_milestone(row):
    return {"id": row.id, "title": row.title, "dueDate": row.due_date.isoformat() if row.due_date else None, "status": row.status, "notes": row.notes, "position": row.position, "completedAt": row.completed_at.isoformat() if row.completed_at else None}


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def project_detail_view(request, project_id):
    project = _get(project_id, request.user)
    milestones = [serialize_milestone(m) for m in ProjectMilestone.objects.filter(project_id=project_id).order_by("position", "due_date", "id")]
    team = set_members_read(project_id)
    tasks = Task.objects.filter(project_id=project_id).select_related("assignee", "content").order_by("due_date", "created_at")
    if request.user.role.get("name") != "admin":
        if request.user.role.get("name") == "department_manager":
            dept = (request.user.profile.get("department") or {}).get("id")
            tasks = tasks.filter(department_id=dept) if dept else tasks.none()
        else:
            tasks = tasks.filter(Q(assignee_id=request.user.id) | Q(created_by_id=request.user.id) | Q(project__members__user_id=request.user.id)).distinct()
    status_counts = {item["status"]: item["count"] for item in tasks.values("status").annotate(count=Count("id"))}
    total = sum(status_counts.values())
    completed, cancelled = status_counts.get("completed", 0), status_counts.get("cancelled", 0)
    task_rows = list(tasks)
    task_values = [{"id": t.id, "taskCode": t.task_code, "title": t.title, "status": t.status, "priority": t.priority, "dueDate": t.due_date.isoformat() if t.due_date else None, "completedAt": t.completed_at.isoformat() if t.completed_at else None, "assignee": {"id": t.assignee_id, "name": t.assignee.name} if t.assignee_id else None, "contentId": t.content.sheet_row_id if t.content_id else None} for t in task_rows]
    open_rows = [t for t in task_rows if t.status not in ("completed", "cancelled")]
    today = timezone.localdate()
    week_end = today + timedelta(days=7)
    overdue = [t for t in open_rows if t.due_date and t.due_date < today]
    upcoming = [t for t in open_rows if t.due_date and today <= t.due_date <= today.fromordinal(today.toordinal() + 7)]
    communications = [{"id": c.id, "commType": c.comm_type, "message": c.message, "commDate": c.comm_date.isoformat(), "followUpDate": c.follow_up_date.isoformat() if c.follow_up_date else None, "addedBy": {"id": c.added_by_id, "name": c.added_by.name} if c.added_by_id else None} for c in Communication.objects.filter(project_id=project_id).select_related("added_by").order_by("-comm_date")[:10]]
    content_ids = {t.content_id for t in task_rows if t.content_id}
    if content_ids:
        content_rows = Content.objects.filter(pk__in=content_ids).order_by("content_date", "id")
    elif project.department_id and project.department.name.strip().lower() in ("smm", "video editing", "video & reel editing"):
        content_rows = Content.objects.filter(client_id=project.client_id).exclude(status="cancelled").order_by("-content_date", "-id")[:10]
    else:
        content_rows = Content.objects.none()
    content = [{"id": c.sheet_row_id, "contentTopic": c.content_topic, "contentType": c.content_type, "platform": c.platform, "status": c.status, "finalDeadline": c.final_deadline.isoformat() if c.final_deadline else None} for c in content_rows]
    activity = []
    role = request.user.role.get("name", "").lower()
    if role == "admin":
        logs = ActivityLog.objects.filter(
            Q(entity_type="project", entity_id=project_id)
            | Q(entity_type="task", entity_id__in=[t.id for t in task_rows])
        ).order_by("-created_at")[:25]
        activity = [{"id": log.id, "action": log.action, "entityType": log.entity_type, "entityId": log.entity_id, "description": log.description, "createdAt": log.created_at.isoformat()} for log in logs]
    elif is_video_editor(request.user):
        logs = ActivityLog.objects.filter(
            entity_type="project", entity_id=project_id,
        ).order_by("-created_at")[:25]
        activity = [{"id": log.id, "action": log.action, "entityType": log.entity_type, "entityId": log.entity_id, "description": log.description, "createdAt": log.created_at.isoformat()} for log in logs]
    compact_tasks = [{k: v for k, v in row.items() if k in ("id", "taskCode", "title", "status", "priority", "dueDate", "completedAt", "assignee", "contentId")} for row in task_values]
    return _ok({"project": serialize_project(project), "team": team, "tasks": compact_tasks, "milestones": milestones, "content": content, "progress": {"totalTasks": total, "completedTasks": completed, "cancelledTasks": cancelled, "openTasks": total - cancelled - completed, "percent": round(completed / (total - cancelled) * 100) if total > cancelled else 0, "tasksByStatus": status_counts}, "deadlines": {"startDate": project.start_date.isoformat() if project.start_date else None, "endDate": project.end_date.isoformat() if project.end_date else None, "daysRemaining": (project.end_date - today).days if project.end_date else None, "isOverdue": bool(project.end_date and project.end_date < today and project.status in ("not_started", "in_progress", "pending_approval", "revision_required", "on_hold")), "overdueTaskCount": len(overdue), "overdueTasks": [t for t in task_values if t["dueDate"] and t["status"] not in ("completed", "cancelled") and t["dueDate"] < today.isoformat()][:10], "upcomingTasks": [t for t in task_values if t["dueDate"] and t["status"] not in ("completed", "cancelled") and today.isoformat() <= t["dueDate"] <= week_end.isoformat()][:10]}, "communications": communications, "activity": activity}, "Project detail")


def set_members_read(project_id):
    rows = ProjectMember.objects.filter(project_id=project_id).select_related("user", "user__department").order_by("assigned_at")
    return [{"id": r.id, "roleInProject": r.role_in_project, "assignedAt": r.assigned_at.isoformat(), "user": {"id": r.user_id, "name": r.user.name, "designation": r.user.designation, "status": r.user.status, "department": {"id": r.user.department_id, "name": r.user.department.name} if r.user.department_id else None}} for r in rows]
