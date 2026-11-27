from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .serializers import AttendanceMonthQuerySerializer, DailyQuerySerializer, MonthlyQuerySerializer, SessionCorrectionSerializer, SessionQuerySerializer
from .services import business_date_key, correct_session, daily, monthly, my_today, sessions, user_month


def _ok(data, message, code=status.HTTP_200_OK):
    return Response({"success": True, "message": message, "data": data}, status=code)


def _admin(request):
    if request.user.role.get("name", "").lower() != "admin":
        raise PermissionDenied("You do not have permission to access this resource")


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def attendance_me_today(request):
    return _ok(my_today(request.user.id), "Today")


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def attendance_me_month(request):
    query = AttendanceMonthQuerySerializer(data=request.query_params)
    query.is_valid(raise_exception=True)
    month = query.validated_data.get("month", business_date_key().strftime("%Y-%m"))
    return _ok(user_month(request.user.id, month), "My attendance")


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def attendance_daily(request):
    _admin(request)
    query = DailyQuerySerializer(data=request.query_params)
    query.is_valid(raise_exception=True)
    values = query.validated_data
    return _ok(daily(values.get("date", business_date_key()), values.get("department_id")), "Daily attendance")


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def attendance_monthly(request):
    _admin(request)
    query = MonthlyQuerySerializer(data=request.query_params)
    query.is_valid(raise_exception=True)
    values = query.validated_data
    month = values.get("month", business_date_key().strftime("%Y-%m"))
    return _ok(monthly(month, values.get("department_id")), "Monthly attendance")


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def attendance_user(request, user_id):
    _admin(request)
    query = AttendanceMonthQuerySerializer(data=request.query_params)
    query.is_valid(raise_exception=True)
    month = query.validated_data.get("month", business_date_key().strftime("%Y-%m"))
    return _ok(user_month(user_id, month), "Employee attendance")


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def attendance_sessions(request):
    _admin(request)
    incoming = request.query_params.copy()
    if "from" in incoming:
        incoming["from_date"] = incoming.get("from")
    query = SessionQuerySerializer(data=incoming)
    query.is_valid(raise_exception=True)
    return _ok(sessions(query.validated_data), "Login/logout history")


@api_view(["PATCH"])
@permission_classes([IsAuthenticated])
def attendance_correct(request, session_id):
    _admin(request)
    serializer = SessionCorrectionSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    values = serializer.validated_data
    values["logoutAt"] = values["logoutAt"].isoformat()
    return _ok({"session": correct_session(session_id, values, request.user)}, "Session corrected")
