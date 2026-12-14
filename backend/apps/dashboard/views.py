from rest_framework import serializers
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from django.utils import timezone

from apps.common.serializers import DateQueryField, EnumField, PositiveIdField
from apps.tasks.serializers import TASK_STATUSES
from .services import admin_dashboard, department_manager_dashboard, my_dashboard
from .smm_services import admin_smm_dashboard, smm_dashboard
from .video_editor_services import video_editor_dashboard


class DashboardQuerySerializer(serializers.Serializer):
    today = serializers.DateField(required=False, input_formats=["%Y-%m-%d"])

    def validate_today(self, value):
        if abs((value - timezone.localdate()).days) > 1:
            raise serializers.ValidationError("today must be within a day of the current date")
        return value


class AdminSmmQuerySerializer(serializers.Serializer):
    employee_id = PositiveIdField(required=False)
    client_id = PositiveIdField(required=False)
    status = EnumField(values=TASK_STATUSES, label="Status", required=False)
    date = DateQueryField(required=False)
    date_from = DateQueryField(required=False)
    date_to = DateQueryField(required=False)

    def validate(self, attrs):
        if attrs.get("date_from") and attrs.get("date_to") and attrs["date_to"] < attrs["date_from"]:
            raise serializers.ValidationError({"date_to": "End date cannot be before start date"})
        return attrs


def _ok(data, message):
    return Response({"success": True, "message": message, "data": data})


def _normalized_smm_params(query_params):
    mapped = {}
    for target, aliases in (
        ("employee_id", ("employee_id", "employeeId")),
        ("client_id", ("client_id", "clientId")),
        ("status", ("status",)),
        ("date", ("date",)),
        ("date_from", ("date_from", "dateFrom")),
        ("date_to", ("date_to", "dateTo")),
    ):
        for key in aliases:
            val = query_params.get(key)
            if val not in (None, ""):
                mapped[target] = val
                break
    return mapped


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def dashboard_me(request):
    query = DashboardQuerySerializer(data=request.query_params)
    query.is_valid(raise_exception=True)
    today = query.validated_data.get("today", timezone.localdate())
    return _ok(my_dashboard(request.user.id, today), "Dashboard")


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def dashboard_smm(request):
    profile = request.user.profile
    role = (profile.get("role") or {}).get("name", "").lower()
    department = (profile.get("department") or {}).get("name", "").lower()
    if role != "admin" and department != "smm":
        raise PermissionDenied("You do not have permission to access this resource")
    return _ok(smm_dashboard(request.user, timezone.localdate()), "SMM dashboard")


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def dashboard_video_editor(request):
    profile = request.user.profile
    role = (profile.get("role") or {}).get("name", "").lower()
    department = (profile.get("department") or {}).get("name", "").strip().lower()
    if role != "admin" and department not in ("video editing", "video & reel editing"):
        raise PermissionDenied("You do not have permission to access this resource")
    return _ok(video_editor_dashboard(request.user, timezone.localdate()), "Video Editor dashboard")


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def dashboard_admin(request):
    role = request.user.role.get("name", "").lower()
    if role not in ("admin", "department_manager"):
        raise PermissionDenied("You do not have permission to access this resource")
    if role == "admin":
        return _ok(admin_dashboard(None), "Super Admin dashboard")
    return _ok(department_manager_dashboard(request.user.id), "Department dashboard")


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def dashboard_admin_smm(request):
    if request.user.role.get("name", "").lower() != "admin":
        raise PermissionDenied("You do not have permission to access this resource")
    serializer = AdminSmmQuerySerializer(data=_normalized_smm_params(request.query_params))
    serializer.is_valid(raise_exception=True)
    return _ok(admin_smm_dashboard(serializer.validated_data, timezone.localdate()), "Admin SMM analytics")
