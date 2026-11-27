"""Compatibility adapter for the existing users/attendance/activity tables."""
import hashlib
import os
import re
import secrets
from datetime import datetime, timedelta, timezone as datetime_timezone

import bcrypt
import jwt
from django.conf import settings
from django.core.cache import cache
from django.db import IntegrityError, connection, transaction
from django.utils import timezone
from rest_framework.exceptions import AuthenticationFailed, NotFound, PermissionDenied, ValidationError
from apps.common.models import ActivityLog, Department, Notification, Role, User


ISSUER = "sage-crm"
ACTIVITY_THROTTLE = timedelta(minutes=5)


class LegacyUser:
    """Minimal authenticated principal populated from the current MySQL rows."""
    is_authenticated = True
    is_anonymous = False

    def __init__(self, profile):
        self.profile = profile
        self.id = profile["id"]
        self.pk = self.id

    @property
    def role(self):
        return {"id": self.profile["role"]["id"], "name": self.profile["role"]["name"]}


def _public_profile(user_id):
    with connection.cursor() as cursor:
        cursor.execute(
            """SELECT u.id, u.employee_code, u.name, u.username, u.email, u.mobile,
                      u.designation, u.profile_image, u.joining_date, u.status,
                      u.created_at, r.id, r.name, d.id, d.name
               FROM users u JOIN roles r ON r.id = u.role_id
               LEFT JOIN departments d ON d.id = u.department_id
               WHERE u.id = %s LIMIT 1""",
            [user_id],
        )
        row = cursor.fetchone()
    if not row:
        return None
    return {
        "id": row[0], "employeeCode": row[1], "name": row[2], "username": row[3],
        "email": row[4], "mobile": row[5], "designation": row[6],
        "profileImage": row[7], "joiningDate": row[8].isoformat() if row[8] else None,
        "status": row[9], "createdAt": row[10].isoformat() if row[10] else None,
        "role": {"id": row[11], "name": row[12]},
        "department": {"id": row[13], "name": row[14]} if row[13] is not None else None,
    }


def _activity(user_id, action, entity_id=None, description="", request=None):
    ip = request.META.get("REMOTE_ADDR") if request else None
    if ip and len(ip) > 45:
        ip = ip[:45]
    with connection.cursor() as cursor:
        cursor.execute(
            "INSERT INTO activity_logs (user_id, action, entity_type, entity_id, description, ip_address, created_at) VALUES (%s,%s,%s,%s,%s,%s,%s)",
            [user_id, action, "attendance" if action.startswith("ATTENDANCE_") else "user", entity_id, description[:255] or None, ip, timezone.now()],
        )


def _jwt_lifetime():
    raw = os.environ.get("JWT_EXPIRES_IN", "8h").strip()
    match = re.fullmatch(r"(\d+(?:\.\d+)?)(ms|s|m|h|d|w|y)?", raw)
    if not match:
        raise RuntimeError("Unsupported JWT_EXPIRES_IN format")
    amount, unit = float(match.group(1)), match.group(2) or "ms"
    seconds = amount * {"ms": .001, "s": 1, "m": 60, "h": 3600, "d": 86400, "w": 604800, "y": 31536000}[unit]
    return timedelta(seconds=seconds), raw


def _token(user, session_id):
    lifetime, _ = _jwt_lifetime()
    now = datetime.now(datetime_timezone.utc)
    payload = {"sub": user["id"], "username": user["username"], "role": user["role"]["name"], "sid": session_id,
               "iss": ISSUER, "iat": now, "exp": now + lifetime}
    return jwt.encode(payload, os.environ.get("JWT_SECRET", ""), algorithm="HS256")


def _business_date(now):
    from zoneinfo import ZoneInfo
    local = now.astimezone(ZoneInfo(os.environ.get("BUSINESS_TIMEZONE", "Asia/Kolkata")))
    return local.date()


def login(identifier, password, request, account_type="employee"):
    with connection.cursor() as cursor:
        cursor.execute(
            """SELECT u.id, u.username, u.password_hash, u.status, u.registration_status, r.name
               FROM users u JOIN roles r ON r.id = u.role_id
               WHERE u.username = %s OR u.email = %s LIMIT 1""",
            [identifier, identifier],
        )
        row = cursor.fetchone()

    if not row:
        # Keep unknown-user timing close to a normal bcrypt verification.
        rounds = int(os.environ.get("BCRYPT_SALT_ROUNDS", "12"))
        bcrypt.checkpw(password.encode("utf-8")[:72], bcrypt.hashpw(secrets.token_bytes(32), bcrypt.gensalt(rounds=rounds)))
        raise AuthenticationFailed("Invalid username/email or password", code="INVALID_CREDENTIALS")

    user_id, username, stored_hash, status, registration_status, role_name = row
    try:
        matched = bcrypt.checkpw(password.encode("utf-8")[:72], stored_hash.encode())
    except (ValueError, TypeError):
        matched = False
    if not matched:
        _activity(user_id, "LOGIN_FAILED", user_id, f"Failed login for {username}: wrong password", request)
        raise AuthenticationFailed("Invalid username/email or password", code="INVALID_CREDENTIALS")
    if registration_status == "pending":
        raise PermissionDenied("Your registration is waiting for admin approval.", code="REGISTRATION_PENDING")
    if registration_status == "rejected":
        raise PermissionDenied("Your registration was not approved. Contact an administrator.", code="REGISTRATION_REJECTED")
    if status != "active":
        _activity(user_id, "LOGIN_FAILED", user_id, f"Failed login for {username}: account is inactive", request)
        raise PermissionDenied("This account is inactive. Contact your administrator.", code="ACCOUNT_INACTIVE")
    if (account_type == "admin") != (role_name.lower() == "admin"):
        raise PermissionDenied("Choose the correct account type for this login.", code="ACCOUNT_TYPE_MISMATCH")

    now = timezone.now()
    with transaction.atomic():
        with connection.cursor() as cursor:
            cursor.execute(
                "INSERT INTO attendance (user_id, login_at, session_status, work_date, created_at, updated_at) VALUES (%s,%s,'open',%s,%s,%s)",
                [user_id, now, _business_date(now), now, now],
            )
            session_id = cursor.lastrowid
        _activity(user_id, "ATTENDANCE_LOGIN", session_id, f"{username} logged in (work date {_business_date(now).isoformat()})", request)
    profile = _public_profile(user_id)
    _, expires_in = _jwt_lifetime()
    return {"token": _token(profile, session_id), "expiresIn": expires_in, "user": profile}


def register_employee(data, request):
    if User.objects.filter(username=data["username"]).exists():
        raise ValidationError({"username": "That username is already registered."}, code="DUPLICATE_FIELD")
    if User.objects.filter(email=data["email"]).exists():
        raise ValidationError({"email": "That email address is already registered."}, code="DUPLICATE_FIELD")
    try:
        role = Role.objects.get(name="employee")
        department = Department.objects.get(pk=data["department_id"])
    except (Role.DoesNotExist, Department.DoesNotExist) as exc:
        raise ValidationError("Employee registration is not configured for that department.", code="REGISTRATION_CONFIG_ERROR") from exc

    now = timezone.now()
    encoded = bcrypt.hashpw(data["password"].encode("utf-8"), bcrypt.gensalt(rounds=int(os.environ.get("BCRYPT_SALT_ROUNDS", "12")))).decode("ascii")
    try:
        with transaction.atomic():
            employee = User.objects.create(
                name=data["name"], username=data["username"], email=data["email"],
                password_hash=encoded, role=role, department=department,
                designation=data.get("designation") or None, status="inactive",
                registration_status="pending", created_at=now, updated_at=now,
            )
            ActivityLog.objects.create(
                user=None, action="EMPLOYEE_REGISTRATION_REQUESTED", entity_type="user",
                entity_id=employee.id, description=f"Registration request from {employee.name} ({employee.email})",
                ip_address=(request.META.get("REMOTE_ADDR") or "")[:45] or None, created_at=now,
            )
            for admin in User.objects.filter(role__name="admin", status="active").only("id"):
                Notification.objects.create(
                    user_id=admin.id, title="Employee registration request",
                    message=f"{employee.name} ({employee.email}) is waiting for registration approval.",
                    type="approval_update", is_read=False, created_at=now,
                )
    except IntegrityError as exc:
        # Handle concurrent submissions that race the unique username/email constraints.
        raise ValidationError("That username or email address is already registered.", code="DUPLICATE_FIELD") from exc
    return {"id": employee.id, "name": employee.name, "username": employee.username, "email": employee.email, "registrationStatus": "pending"}


def resolve_token(token, request):
    try:
        payload = jwt.decode(token, os.environ.get("JWT_SECRET", ""), algorithms=["HS256"], issuer=ISSUER, options={"verify_sub": False})
    except jwt.ExpiredSignatureError as exc:
        raise AuthenticationFailed("Session expired, please log in again", code="TOKEN_EXPIRED") from exc
    except jwt.PyJWTError as exc:
        raise AuthenticationFailed("Invalid authentication token", code="TOKEN_INVALID") from exc
    user_id, session_id = payload.get("sub"), payload.get("sid")
    if not isinstance(user_id, int) or user_id <= 0 or not isinstance(session_id, int) or session_id <= 0:
        raise AuthenticationFailed("Invalid authentication token", code="TOKEN_INVALID")
    profile = _public_profile(user_id)
    if profile is None:
        raise AuthenticationFailed("Account no longer exists", code="USER_NOT_FOUND")
    if profile["status"] != "active":
        raise PermissionDenied("This account is inactive. Contact your administrator.", code="ACCOUNT_INACTIVE")

    with connection.cursor() as cursor:
        cursor.execute("SELECT session_status, updated_at FROM attendance WHERE id=%s AND user_id=%s", [session_id, user_id])
        session = cursor.fetchone()
        if not session or session[0] != "open":
            raise AuthenticationFailed("Your session has ended. Please log in again.", code="SESSION_ENDED")
        if (now := timezone.now()) - session[1] > ACTIVITY_THROTTLE:
            cursor.execute("UPDATE attendance SET updated_at=%s WHERE id=%s AND session_status='open'", [now, session_id])

    request.session_id = session_id
    request.crm_profile = profile
    return LegacyUser(profile)


def close_session(user_id, session_id, request):
    now = timezone.now()
    with transaction.atomic(), connection.cursor() as cursor:
        cursor.execute("SELECT login_at, session_status FROM attendance WHERE id=%s AND user_id=%s FOR UPDATE", [session_id, user_id])
        row = cursor.fetchone()
        if not row or row[1] != "open":
            return None
        duration = max(0, int((now - row[0]).total_seconds() // 60))
        cursor.execute("UPDATE attendance SET logout_at=%s, duration_minutes=%s, session_status='closed', updated_at=%s WHERE id=%s", [now, duration, now, session_id])
        profile = _public_profile(user_id)
        _activity(user_id, "ATTENDANCE_LOGOUT", session_id, f"{profile['name']} logged out after {duration} min", request)
    return duration


def login_throttle(request, identifier):
    """Small fixed-window failed-login limiter compatible with existing defaults."""
    ip = request.META.get("REMOTE_ADDR", "unknown")
    digest = hashlib.sha256(identifier.strip().lower().encode()).hexdigest()
    window = 15 * 60
    limits = [(f"django-login-ip:{ip}", int(os.environ.get("LOGIN_RATE_LIMIT_IP_MAX", "100"))),
              (f"django-login-account:{ip}:{digest}", int(os.environ.get("LOGIN_RATE_LIMIT_MAX", "10")))]
    for key, limit in limits:
        bucket = int(timezone.now().timestamp() // window)
        cache_key = f"{key}:{bucket}"
        count = cache.get(cache_key)
        if count is None:
            cache.add(cache_key, 0, timeout=window)
            count = cache.get(cache_key, 0)
        if int(count) >= limit:
            return max(1, window - int(timezone.now().timestamp()) % window)
    return 0


def count_failed_login(request, identifier):
    ip = request.META.get("REMOTE_ADDR", "unknown")
    digest = hashlib.sha256(identifier.strip().lower().encode()).hexdigest()
    window = 15 * 60
    bucket = int(timezone.now().timestamp() // window)
    for key in (f"django-login-ip:{ip}:{bucket}", f"django-login-account:{ip}:{digest}:{bucket}"):
        cache.set(key, int(cache.get(key, 0)) + 1, timeout=window)


def complete_credential_setup(values):
    """Consume a single-use invitation/reset token and update its account."""
    from apps.common.models import AccountCredentialToken

    digest = hashlib.sha256(values["token"].encode("utf-8")).hexdigest()
    now = timezone.now()
    try:
        credential = AccountCredentialToken.objects.select_for_update().get(
            token_hash=digest,
            purpose=values["purpose"],
            consumed_at__isnull=True,
            expires_at__gt=now,
        )
    except AccountCredentialToken.DoesNotExist as exc:
        raise ValidationError("This link is invalid or has expired", code="CREDENTIAL_TOKEN_INVALID") from exc

    password_hash = bcrypt.hashpw(
        values["password"].encode("utf-8"),
        bcrypt.gensalt(rounds=int(os.environ.get("BCRYPT_SALT_ROUNDS", "12"))),
    ).decode("ascii")
    with transaction.atomic():
        # Conditional update protects against concurrent reuse of a single-use token.
        with connection.cursor() as cursor:
            cursor.execute(
                "UPDATE account_credential_tokens SET consumed_at=%s WHERE id=%s AND consumed_at IS NULL AND expires_at>%s",
                [now, credential.id, now],
            )
            if cursor.rowcount != 1:
                raise ValidationError("This link is invalid or has expired", code="CREDENTIAL_TOKEN_INVALID")
            if values["purpose"] == "invitation":
                cursor.execute("UPDATE users SET password_hash=%s, status='active', updated_at=%s WHERE id=%s", [password_hash, now, credential.user_id])
            else:
                cursor.execute("UPDATE users SET password_hash=%s, updated_at=%s WHERE id=%s", [password_hash, now, credential.user_id])
        _activity(
            credential.user_id,
            "EMPLOYEE_ACTIVATED" if values["purpose"] == "invitation" else "EMPLOYEE_PASSWORD_CHANGED",
            credential.user_id,
            "Invitation accepted and account activated" if values["purpose"] == "invitation" else "Password reset completed",
        )
    # Tokens are tied to an attendance session. Closing open sessions revokes
    # any previously issued bearer tokens without changing account identity.
    with connection.cursor() as cursor:
        cursor.execute("SELECT id, login_at FROM attendance WHERE user_id=%s AND session_status='open'", [credential.user_id])
        sessions = cursor.fetchall()
    for session_id, login_at in sessions:
        close_session(credential.user_id, session_id, None)
