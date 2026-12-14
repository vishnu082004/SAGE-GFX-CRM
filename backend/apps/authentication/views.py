from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.exceptions import AuthenticationFailed, PermissionDenied, Throttled
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response

from apps.common.models import Department
from .authentication import LegacyJWTAuthentication
from .permissions import IsAdminRole
from .services import close_session, complete_credential_setup, count_failed_login, endpoint_throttle, login, login_throttle, refresh_access_token, register_employee
from .serializers import CredentialSetupSerializer, EmployeeRegistrationSerializer, LoginSerializer, RefreshSerializer


def _ok(data, message):
    return Response({"success": True, "message": message, "data": data})


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
def login_view(request):
    serializer = LoginSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    values = serializer.validated_data
    retry = login_throttle(request, values["identifier"])
    if retry:
        raise Throttled(wait=retry, detail="Too many failed attempts. Try again later.")
    try:
        result = login(values["identifier"], values["password"], request, values["accountType"])
    except (AuthenticationFailed, PermissionDenied):
        count_failed_login(request, values["identifier"])
        raise
    return _ok(result, "Login successful")


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
def refresh_view(request):
    retry = endpoint_throttle(request, "refresh", limit=30, window=5 * 60)
    if retry:
        raise Throttled(wait=retry, detail="Too many refresh requests. Try again shortly.")
    serializer = RefreshSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    try:
        result = refresh_access_token(serializer.validated_data["refreshToken"])
    except AuthenticationFailed as exc:
        return Response({
            "success": False,
            "message": str(exc.detail),
            "data": None,
            "code": str(exc.get_codes()).upper(),
        }, status=401)
    return _ok(result, "Session refreshed")


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
def register_view(request):
    retry = endpoint_throttle(request, "register", limit=10, window=15 * 60)
    if retry:
        raise Throttled(wait=retry, detail="Too many registration attempts. Try again later.")
    serializer = EmployeeRegistrationSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    result = register_employee(serializer.validated_data, request)
    return Response({
        "success": True,
        "message": "Registration submitted. You can sign in after an administrator approves your account.",
        "data": result,
    }, status=202)


@api_view(["GET"])
@authentication_classes([])
@permission_classes([AllowAny])
def registration_options_view(_request):
    from apps.departments.services import DEPARTMENTS

    departments = Department.objects.filter(name__in=DEPARTMENTS).order_by("name").values("id", "name")
    return _ok({"departments": list(departments)}, "Registration options")


@api_view(["POST"])
@authentication_classes([LegacyJWTAuthentication])
@permission_classes([IsAuthenticated])
def logout_view(request):
    duration = close_session(request.user.id, request.session_id, request)
    return _ok({"userId": request.user.id, "durationMinutes": duration}, "Logged out successfully")


@api_view(["GET"])
@authentication_classes([LegacyJWTAuthentication])
@permission_classes([IsAuthenticated])
def me_view(request):
    return _ok({"user": request.crm_profile}, "Current user")


@api_view(["GET"])
@authentication_classes([LegacyJWTAuthentication])
@permission_classes([IsAuthenticated, IsAdminRole])
def admin_check_view(request):
    return _ok({"role": request.user.role["name"]}, "Admin access confirmed")


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
def credential_setup_view(request):
    retry = endpoint_throttle(request, "credential-setup", limit=10, window=15 * 60)
    if retry:
        raise Throttled(wait=retry, detail="Too many credential setup attempts. Try again later.")
    serializer = CredentialSetupSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    complete_credential_setup(serializer.validated_data)
    return _ok({"success": True}, "Account credentials updated")
