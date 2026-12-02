from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.common.models import Client, User
from .serializers import (ApprovalResponseSerializer, ApprovalSubmissionSerializer,
                          ContentWriteSerializer, RevisionSubmissionSerializer)
from .services import (can_manage, create_content, delete_content, finalize_approval, list_approvals,
                       list_content, record_client_response, serialize_approval, serialize_content,
                       list_all_revisions, list_revisions, serialize_revision, submit_for_approval,
                       submit_revision, update_content, visible_content)
from .google_sheets import call_apps_script


def _ok(data, message, code=status.HTTP_200_OK):
    return Response({"success": True, "message": message, "data": data}, status=code)


@api_view(["GET", "POST"])
@permission_classes([IsAuthenticated])
def content_list(request):
    if request.method == "GET":
        return _ok(list_content(request.user, request.query_params.get("search", "").strip()), "Content calendar")
    serializer = ContentWriteSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    item = create_content(serializer.validated_data, request.user)
    return _ok({"item": serialize_content(item)}, "Content created", status.HTTP_201_CREATED)


@api_view(["PUT", "PATCH", "DELETE"])
@permission_classes([IsAuthenticated])
def content_detail(request, content_id):
    if request.method == "DELETE":
        return _ok(delete_content(content_id, request.user), "Content deleted")
    serializer = ContentWriteSerializer(data=request.data, partial=True)
    serializer.is_valid(raise_exception=True)
    current = visible_content(request.user).filter(sheet_row_id=content_id).first()
    if not current:
        raise NotFound("Content record not found")
    if not can_manage(request.user, current):
        raise PermissionDenied("You cannot edit this content record")
    values = dict(serializer.validated_data)
    if not values:
        raise ValidationError("Provide at least one field to update")
    item = update_content(content_id, values, request.user)
    return _ok({"item": serialize_content(item)}, "Content updated")


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def content_options(request):
    role = (request.user.role.get("name") or "").lower()
    visible = visible_content(request.user)
    client_ids = visible.exclude(client_id__isnull=True).values_list("client_id", flat=True).distinct()
    clients = Client.objects.filter(pk__in=client_ids).order_by("name")
    people = User.objects.filter(status="active").select_related("department").order_by("name")
    if role != "admin":
        department = (request.user.profile.get("department") or {}).get("id")
        if role == "department_manager" and department:
            people = people.filter(department_id=department)
        elif (request.user.profile.get("department") or {}).get("name", "").lower() == "smm":
            people = people.filter(department__name__in=("SMM", "SEO", "Web Development", "Videography", "Video Editing"))
        else:
            people = people.filter(pk=request.user.id)
    return _ok({
        "clients": [{"id": c.id, "name": c.name} for c in clients],
        "people": [{"id": u.id, "name": u.name, "designation": u.designation,
                    "department": u.department.name if u.department_id else None} for u in people],
    }, "Content options")


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def content_approvals(request, content_id=None):
    if content_id is not None and not visible_content(request.user).filter(sheet_row_id=content_id).exists():
        raise NotFound("Content record not found")
    return _ok({"approvals": list_approvals(request.user, content_id)}, "Client approval history")


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def submit_content_approval(request, content_id):
    serializer = ApprovalSubmissionSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    row = submit_for_approval(content_id, serializer.validated_data, request.user)
    return _ok({"approval": serialize_approval(row)}, "Content submission recorded", status.HTTP_201_CREATED)


@api_view(["PATCH"])
@permission_classes([IsAuthenticated])
def approval_response(request, approval_id):
    serializer = ApprovalResponseSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    row = record_client_response(approval_id, serializer.validated_data, request.user)
    return _ok({"approval": serialize_approval(row)}, "Client response recorded")


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def approval_finalize(request, approval_id):
    row = finalize_approval(approval_id, request.user)
    return _ok({"approval": serialize_approval(row)}, "Final client approval recorded")


WORKSPACE_ACTIONS = {
    "workspaceList", "workspaceGet", "workspaceSave", "workspaceAddRow",
    "workspaceUpdateCell", "workspaceDeleteRow", "workspaceAddColumn",
    "workspaceUpdateHeader", "workspaceDeleteColumn",
}
ACTIVE_WORKSPACE_DEPARTMENTS = {"seo", "smm", "web development", "videography", "video editing"}


def _workspace_department(request, supplied):
    value = str(supplied or "").strip()
    if value.lower() not in ACTIVE_WORKSPACE_DEPARTMENTS:
        raise ValidationError({"department": "Choose one of the five active content departments."})
    role = (request.user.role.get("name") or "").lower()
    own = ((request.user.profile.get("department") or {}).get("name") or "").strip().lower()
    if role != "admin" and own != "smm" and own != value.lower():
        raise PermissionDenied("You cannot access this department workspace")
    return value


def _workspace_write_allowed(request, department):
    role = (request.user.role.get("name") or "").lower()
    own = ((request.user.profile.get("department") or {}).get("name") or "").strip().lower()
    if role != "admin" and not (role == "department_manager" and own == department.lower()):
        raise PermissionDenied("Only Admin or the department manager can change workspace rows or structure")


@api_view(["GET", "POST"])
@permission_classes([IsAuthenticated])
def content_workspace(request, action=None):
    action = action or ("workspaceList" if request.method == "GET" else "workspaceSave")
    if action not in WORKSPACE_ACTIONS:
        raise NotFound("Workspace action not found")
    body = request.data if request.method == "POST" else {}
    supplied_department = request.query_params.get("department") if request.method == "GET" else body.get("department") or (body.get("workspace") or {}).get("department")
    department = _workspace_department(request, supplied_department)
    if request.method == "POST":
        _workspace_write_allowed(request, department)
        payload = {"workspace": body} if action == "workspaceSave" else dict(body)
    else:
        payload = {"department": department}
    result = call_apps_script(action, **payload)
    return _ok(result, "Content workspace")


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def historical_workspace(request):
    if (request.user.role.get("name") or "").lower() != "admin":
        raise PermissionDenied("Only Admin can review historical department tabs")
    department = request.query_params.get("department", "")
    if department not in {"Graphic Design", "Video & Reel Editing"}:
        raise ValidationError({"department": "Choose Graphic Design or Video & Reel Editing."})
    return _ok(call_apps_script("workspaceHistoricalList", department=department), "Read-only historical workspace")


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def content_sync_status(request):
    role = (request.user.role.get("name") or "").lower()
    if role != "admin":
        raise PermissionDenied("Only Admin can inspect Google Sheets synchronization")
    diagnostic = call_apps_script("ping")
    return _ok({"status": "connected", "diagnostic": diagnostic}, "Google Sheets connection")


@api_view(["GET", "POST"])
@permission_classes([IsAuthenticated])
def content_revisions(request, content_id):
    if request.method == "GET":
        return _ok({"revisions": list_revisions(content_id, request.user)}, "Content revision history")
    serializer = RevisionSubmissionSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    row = submit_revision(content_id, serializer.validated_data["submission_link"], request.user)
    return _ok({"revision": serialize_revision(row)}, "Revised work submitted to SMM")


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def content_revision_list(request):
    return _ok({"revisions": list_all_revisions(request.user)}, "Visible content revisions")
