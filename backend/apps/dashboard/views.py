from datetime import date

from rest_framework import serializers
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .services import admin_dashboard, my_dashboard


class DashboardQuerySerializer(serializers.Serializer):
    today = serializers.DateField(required=False, input_formats=["%Y-%m-%d"])

    def validate_today(self, value):
        from django.utils import timezone
        if abs((value - timezone.localdate()).days) > 1:
            raise serializers.ValidationError("today must be within a day of the current date")
        return value


def _ok(data, message):
    return Response({"success": True, "message": message, "data": data})


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def dashboard_me(request):
    query = DashboardQuerySerializer(data=request.query_params)
    query.is_valid(raise_exception=True)
    from django.utils import timezone
    today = query.validated_data.get("today", timezone.localdate())
    return _ok(my_dashboard(request.user.id, today), "Dashboard")


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def dashboard_admin(request):
    if request.user.role.get("name", "").lower() != "admin":
        raise PermissionDenied("You do not have permission to access this resource")
    return _ok(admin_dashboard(None), "Admin dashboard")
