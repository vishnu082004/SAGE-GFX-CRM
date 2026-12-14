from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import NotFound, PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.common.models import User
from .serializers import RegistrationDecisionSerializer, UserInviteSerializer, UserListQuerySerializer, UserStatusSerializer, UserUpdateSerializer
from .services import change_user_status, decide_registration, get_user, invite_user, issue_password_reset, list_roles, list_users, options, profile, registration_requests, update_user


def _ok(data, message, code=status.HTTP_200_OK):
    return Response({"success": True, "message": message, "data": data}, status=code)


def _role(request):
    return request.user.role.get("name", "")


def _require_admin(request):
    if _role(request).lower() != "admin":
        raise PermissionDenied("You do not have permission to access this resource")


def _require_employee_manager(request):
    if _role(request) not in ("admin", "department_manager"):
        raise PermissionDenied("You do not have permission to access this resource")


@api_view(["GET", "POST"])
@permission_classes([IsAuthenticated])
def users(request):
    if request.method == "GET":
        _require_employee_manager(request)
        serializer = UserListQuerySerializer(data=request.query_params)
        serializer.is_valid(raise_exception=True)
        return _ok(list_users(serializer.validated_data, request.user), "Employees")
    _require_admin(request)
    serializer = UserInviteSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    return _ok(invite_user(serializer.validated_data, request.user), "Employee invitation created", status.HTTP_201_CREATED)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def roles(request):
    _require_admin(request)
    return _ok({"roles": list_roles()}, "Roles")


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def user_options(request):
    role = request.user.role.get("name", "").lower()
    dept = ((request.user.profile.get("department") or {}).get("name") or "").strip().lower()
    if role not in ("admin", "department_manager") and dept != "smm":
        _require_admin(request)
    return _ok({"users": options(request.user)}, "Employee options")


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def pending_registrations(request):
    _require_admin(request)
    rows = registration_requests()
    return _ok({"requests": rows, "count": len(rows)}, "Employee registration requests")


@api_view(["PATCH"])
@permission_classes([IsAuthenticated])
def registration_approval(request, user_id):
    _require_admin(request)
    serializer = RegistrationDecisionSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    result = decide_registration(user_id, serializer.validated_data["decision"], request.user)
    message = "Employee registration approved" if serializer.validated_data["decision"] == "approve" else "Employee registration rejected"
    return _ok({"user": result}, message)


@api_view(["GET", "PUT"])
@permission_classes([IsAuthenticated])
def user_detail(request, user_id):
    _require_employee_manager(request)
    if request.method == "GET":
        return _ok({"user": profile(get_user(user_id, request.user))}, "Employee")
    _require_admin(request)
    serializer = UserUpdateSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    return _ok({"user": profile(update_user(user_id, serializer.validated_data, request.user))}, "Employee updated")


@api_view(["PATCH"])
@permission_classes([IsAuthenticated])
def user_status(request, user_id):
    _require_admin(request)
    serializer = UserStatusSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    row = change_user_status(user_id, serializer.validated_data["status"], request.user)
    message = "Employee activated" if row.status == "active" else "Employee deactivated"
    return _ok({"user": profile(row)}, message)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def password_reset(request, user_id):
    _require_admin(request)
    return _ok(issue_password_reset(user_id, request.user), "Password reset link created")
