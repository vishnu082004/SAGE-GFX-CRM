from django.db.models import Count, Q
from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.common.models import ActivityLog, ClientEditorAssignment, Communication, Project, Service, Task
from apps.content.services import visible_content
from .serializers import ClientCreateSerializer, ClientListQuerySerializer, ClientStatusSerializer, ClientUpdateSerializer
from .services import delete_client, get_client, is_video_editor, list_clients, serialize_client, update_client, create_client, video_editor_options, visible_clients


def _ok(data, message, code=status.HTTP_200_OK):
    return Response({"success": True, "message": message, "data": data}, status=code)


def _admin(request):
    if request.user.role.get("name", "").lower() != "admin":
        raise PermissionDenied("You do not have permission to access this resource")


def _is_admin(request):
    return request.user.role.get("name", "").lower() == "admin"


@api_view(["GET", "POST"])
@permission_classes([IsAuthenticated])
def clients(request):
    if request.method == "POST":
        _admin(request)
        serializer = ClientCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        client = create_client(serializer.validated_data, request.user)
        return _ok({"client": serialize_client(client, include_editor_ids=True)}, "Client created", status.HTTP_201_CREATED)
    query = ClientListQuerySerializer(data=request.query_params)
    query.is_valid(raise_exception=True)
    return _ok(list_clients(query.validated_data, request.user), "Clients")


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def assigned_clients(request):
    if not is_video_editor(request.user):
        raise PermissionDenied("This resource is only available to video editors")
    query = ClientListQuerySerializer(data=request.query_params)
    query.is_valid(raise_exception=True)
    return _ok(list_clients(query.validated_data, request.user, assigned_only=True), "Assigned clients")


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def client_options(request):
    dept = ((request.user.profile.get("department") or {}).get("name") or "").strip().lower()
    if dept == "smm":
        from apps.common.models import Client
        rows = Client.objects.filter(status="active").order_by("name").values("id", "name", "client_code", "status")
    else:
        rows = visible_clients(request.user).order_by("name").values("id", "name", "client_code", "status")
    return _ok({"clients": [{"id": r["id"], "name": r["name"], "clientCode": r["client_code"], "status": r["status"]} for r in rows]}, "Client options")


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def service_options(request):
    _admin(request)
    rows = Service.objects.select_related("department").order_by("name")
    return _ok({"services": [{"id": row.id, "name": row.name, "department": row.department.name if row.department_id else None} for row in rows]}, "Client service options")


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def client_editor_options(request):
    _admin(request)
    return _ok({"editors": video_editor_options()}, "Video editor options")


@api_view(["GET", "PUT", "DELETE"])
@permission_classes([IsAuthenticated])
def client_detail(request, client_id):
    if request.method == "GET":
        client = get_client(client_id, request.user)
        return _ok({"client": serialize_client(client, include_editor_ids=_is_admin(request))}, "Client")
    _admin(request)
    if request.method == "PUT":
        serializer = ClientUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        client = update_client(client_id, serializer.validated_data, request.user)
        return _ok({"client": serialize_client(client, include_editor_ids=True)}, "Client updated")
    return _ok(delete_client(client_id, request.user), "Client deleted")


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def client_overview(request, client_id):
    client = get_client(client_id, request.user)
    projects = Project.objects.filter(client_id=client_id).select_related("department")
    tasks = Task.objects.filter(client_id=client_id).select_related("assignee", "project")
    role = request.user.role.get("name", "").lower()
    if role != "admin":
        profile = getattr(request.user, "profile", {})
        if role == "department_manager":
            department_id = (profile.get("department") or {}).get("id")
            projects = projects.filter(department_id=department_id) if department_id else projects.none()
            tasks = tasks.filter(department_id=department_id) if department_id else tasks.none()
        elif is_video_editor(request.user):
            projects = projects.filter(
                Q(client__editor_assignments__user_id=request.user.id)
                | Q(members__user_id=request.user.id)
            ).distinct()
            tasks = tasks.filter(
                Q(assignee_id=request.user.id)
                | Q(created_by_id=request.user.id)
                | Q(project__members__user_id=request.user.id)
            ).distinct()
        else:
            projects = projects.filter(members__user_id=request.user.id)
            tasks = tasks.filter(assignee_id=request.user.id)

    status_counts = {row["status"]: row["count"] for row in tasks.values("status").annotate(count=Count("id"))}
    active_statuses = {"not_started", "in_progress", "pending_approval", "revision_required"}
    project_rows = projects.order_by("status", "end_date").annotate(task_count=Count("task", distinct=True), member_count=Count("members", distinct=True))
    project_data = [{
        "id": p.id, "projectCode": p.project_code, "name": p.name, "status": p.status,
        "priority": p.priority, "startDate": p.start_date.isoformat() if p.start_date else None,
        "endDate": p.end_date.isoformat() if p.end_date else None,
        "department": {"id": p.department_id, "name": p.department.name} if p.department_id else None,
        "taskCount": p.task_count, "memberCount": p.member_count,
    } for p in project_rows]
    task_rows = tasks.order_by("due_date", "-created_at")[:15]
    task_data = [{
        "id": t.id, "taskCode": t.task_code, "title": t.title, "status": t.status,
        "priority": t.priority, "dueDate": t.due_date.isoformat() if t.due_date else None,
        "assignee": {"id": t.assignee_id, "name": t.assignee.name} if t.assignee_id else None,
        "project": {"id": t.project_id, "name": t.project.name} if t.project_id else None,
    } for t in task_rows]
    communications = [{
        "id": c.id, "commType": c.comm_type, "message": c.message,
        "commDate": c.comm_date.isoformat(), "followUpDate": c.follow_up_date.isoformat() if c.follow_up_date else None,
        "addedBy": {"id": c.added_by_id, "name": c.added_by.name} if c.added_by_id else None,
    } for c in Communication.objects.filter(client_id=client_id).select_related("added_by").order_by("-comm_date")[:10]]
    activity = []
    if role == "admin":
        activity = list(ActivityLog.objects.filter(entity_type="client", entity_id=client_id).order_by("-created_at").values("id", "action", "description", "created_at")[:20])
        activity = [{"id": a["id"], "action": a["action"], "description": a["description"], "createdAt": a["created_at"].isoformat()} for a in activity]
    total_tasks = sum(status_counts.values())
    content_rows = (
        visible_content(request.user)
        .filter(client_id=client_id)
        .exclude(status="cancelled")
        .select_related("designer", "assigned_to")
        .order_by("-content_date", "-id")[:12]
    )
    content_data = [
        {
            "id": c.sheet_row_id,
            "topic": c.content_topic or "Untitled content",
            "platform": c.platform or "",
            "contentType": c.content_type or "",
            "contentDate": c.content_date.isoformat() if c.content_date else None,
            "status": c.status,
            "approvalStatus": c.approval_status,
            "designer": {"id": c.designer_id, "name": c.designer.name} if c.designer_id else None,
            "assignedTo": {"id": c.assigned_to_id, "name": c.assigned_to.name} if c.assigned_to_id else None,
        }
        for c in content_rows
    ]
    dept_name = ((getattr(request.user, "profile", {}).get("department") or {}).get("name") or "").strip().lower()
    assigned_editors = []
    if role in ("admin", "department_manager") or dept_name == "smm":
        assigned_editors = [
            {"id": row.user_id, "name": row.user.name, "designation": row.user.designation}
            for row in ClientEditorAssignment.objects.filter(client_id=client_id)
            .select_related("user")
            .order_by("user__name", "user_id")
        ]
    return _ok({
        "client": serialize_client(client),
        "summary": {
            "projectCount": len(project_data),
            "activeProjectCount": sum(1 for p in project_data if p["status"] in active_statuses),
            "taskCount": total_tasks,
            "openTaskCount": total_tasks - status_counts.get("completed", 0) - status_counts.get("cancelled", 0),
            "completedTaskCount": status_counts.get("completed", 0),
            "overdueTaskCount": tasks.filter(due_date__lt=timezone.localdate()).exclude(status__in=("completed", "cancelled")).count(),
            "tasksByStatus": status_counts,
            "contentCount": len(content_data),
        },
        "assignedEditors": assigned_editors,
        "projects": project_data, "recentTasks": task_data,
        "content": content_data,
        "communications": communications, "activity": activity,
    }, "Client overview")


@api_view(["PATCH"])
@permission_classes([IsAuthenticated])
def client_status(request, client_id):
    _admin(request)
    serializer = ClientStatusSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    client = update_client(client_id, {"status": serializer.validated_data["status"]}, request.user)
    return _ok({"client": serialize_client(client)}, "Client status updated")
