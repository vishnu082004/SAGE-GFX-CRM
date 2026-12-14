"""Employee management and one-time account setup based on user.service.js."""
import hashlib
import secrets
import copy
from datetime import timedelta, timezone as dt_timezone

import bcrypt
from django.db import connection, transaction
from django.db.models import Count, Q
from django.utils import timezone
from rest_framework.exceptions import APIException, NotFound, ValidationError

from apps.common.models import AccountCredentialToken, ActivityLog, Attendance, Department, Role, Task, User


def profile(row):
    return {
        "id": row.id, "employeeCode": row.employee_code, "name": row.name,
        "username": row.username, "email": row.email, "mobile": row.mobile,
        "designation": row.designation, "profileImage": row.profile_image,
        "joiningDate": row.joining_date.isoformat() if row.joining_date else None,
        "status": row.status,
        "registrationStatus": row.registration_status,
        "createdAt": row.created_at.isoformat() if row.created_at else None,
        "updatedAt": row.updated_at.isoformat() if row.updated_at else None,
        "role": {"id": row.role_id, "name": row.role.name},
        "department": {"id": row.department_id, "name": row.department.name} if row.department_id else None,
    }


def _get(user_id):
    try:
        return User.objects.select_related("role", "department").get(pk=user_id)
    except User.DoesNotExist as exc:
        raise NotFound("Employee not found") from exc


def _log(actor, action, row, description):
    ActivityLog.objects.create(user_id=getattr(actor, "id", None), action=action, entity_type="user", entity_id=row.id, description=description[:255], created_at=timezone.now())


def _validate_refs(data):
    if data.get("role_id") and not Role.objects.filter(pk=data["role_id"]).exists():
        raise ValidationError("Selected role does not exist", code="INVALID_ROLE")
    department_id = data.get("department_id")
    if department_id is not None and not Department.objects.filter(pk=department_id).exists():
        raise ValidationError("Selected department does not exist", code="INVALID_DEPARTMENT")


def _unique(data, exclude=None):
    for field, label in (("username", "Username"), ("email", "Email"), ("employee_code", "Employee code")):
        value = data.get(field)
        if value and User.objects.filter(**{field: value}).exclude(pk=exclude).exists():
            raise ValidationError(f'{label} "{value}" is already taken', code="DUPLICATE_FIELD")


def _next_employee_code():
    maximum = 0
    for value in User.objects.filter(employee_code__startswith="EMP").values_list("employee_code", flat=True):
        suffix = (value or "")[3:]
        if suffix.isdigit():
            maximum = max(maximum, int(suffix))
    return f"EMP{maximum + 1:03d}"


def list_users(query, actor):
    rows = User.objects.select_related("role", "department")
    is_admin = actor.role["name"].lower() == "admin"
    if not is_admin:
        department_id = (actor.profile.get("department") or {}).get("id")
        if not department_id:
            return {"users": [], "pagination": {"page": query.get("page", 1), "limit": query.get("limit", 20), "total": 0, "totalPages": 1, "hasPrev": False, "hasNext": False}}
        rows = rows.filter(department_id=department_id)
    search = query.get("search")
    if search:
        rows = rows.filter(Q(name__icontains=search) | Q(username__icontains=search) | Q(email__icontains=search) | Q(employee_code__icontains=search) | Q(designation__icontains=search))
    if "department_id" in query:
        if query["department_id"] is None:
            rows = rows.filter(department_id__isnull=True)
        else:
            rows = rows.filter(department_id=query["department_id"])
    if query.get("role_id"):
        rows = rows.filter(role_id=query["role_id"])
    if query.get("status"):
        rows = rows.filter(status=query["status"])
    sort_map = {"name": "name", "username": "username", "email": "email", "employeeCode": "employee_code", "joiningDate": "joining_date", "createdAt": "created_at", "status": "status"}
    order = sort_map.get(query.get("sort_by", "name"), "name")
    if query.get("sort_dir") == "desc":
        order = f"-{order}"
    page, limit = query.get("page", 1), query.get("limit", 20)
    total = rows.count()
    selected = rows.order_by(order, "id")[(page - 1) * limit:page * limit]
    selected_rows = list(selected)
    task_counts = {row["assignee_id"]: row["count"] for row in Task.objects.filter(assignee_id__in=[user.id for user in selected_rows]).values("assignee_id").annotate(count=Count("id"))}
    users = [{**profile(row), "assignedTaskCount": task_counts.get(row.id, 0)} for row in selected_rows]
    return {"users": users, "pagination": {"page": page, "limit": limit, "total": total, "totalPages": max(1, (total + limit - 1) // limit), "hasPrev": page > 1, "hasNext": page * limit < total}}


def list_roles():
    return list(Role.objects.order_by("name").values("id", "name", "description"))


def options(actor=None):
    rows = User.objects.filter(status="active").select_related("department").order_by("name")
    role = (actor.role.get("name", "") if actor else "").lower()
    department_name = ((actor.profile.get("department") or {}).get("name", "") if actor else "").strip().lower()
    if role == "department_manager":
        if department_name == "smm":
            rows = rows.filter(department__name__in=("SMM", "Video Editing", "Video & Reel Editing", "Videography", "Designing", "Cinematographer"))
        else:
            department_id = (actor.profile.get("department") or {}).get("id")
            rows = rows.filter(department_id=department_id) if department_id else rows.none()
    elif role == "employee" and department_name == "smm":
        rows = rows.filter(department__name__in=("SMM", "Video Editing", "Videography", "SEO", "Web Development"))
    user_list = list(rows)
    counts = {
        item["assignee_id"]: item["count"]
        for item in Task.objects.filter(assignee_id__in=[u.id for u in user_list])
        .exclude(status__in=("completed", "cancelled"))
        .values("assignee_id")
        .annotate(count=Count("id"))
    }
    return [
        {
            "id": row.id,
            "name": row.name,
            "designation": row.designation,
            "activeTaskCount": counts.get(row.id, 0),
            "department": {"id": row.department_id, "name": row.department.name} if row.department_id else None,
        }
        for row in user_list
    ]


def registration_requests():
    rows = User.objects.filter(registration_status="pending").select_related("role", "department").order_by("created_at", "id")
    return [profile(row) for row in rows]


def decide_registration(user_id, decision, actor):
    with transaction.atomic():
        try:
            row = User.objects.select_for_update().select_related("role", "department").get(pk=user_id)
        except User.DoesNotExist as exc:
            raise NotFound("Registration request not found") from exc
        if row.registration_status != "pending":
            raise ValidationError("This registration request has already been reviewed", code="REGISTRATION_ALREADY_REVIEWED")
        now = timezone.now()
        row.registration_status = "approved" if decision == "approve" else "rejected"
        row.status = "active" if decision == "approve" else "inactive"
        row.updated_at = now
        row.save(update_fields=["registration_status", "status", "updated_at"])
        action = "EMPLOYEE_REGISTRATION_APPROVED" if decision == "approve" else "EMPLOYEE_REGISTRATION_REJECTED"
        _log(actor, action, row, f"{row.name}'s employee registration was {row.registration_status}")
        return profile(row)


def get_user(user_id, actor):
    row = _get(user_id)
    department_id = (actor.profile.get("department") or {}).get("id")
    if actor.role["name"] == "department_manager" and row.department_id != department_id:
        raise NotFound("Employee not found")
    return row


def _audit_changes(before, after, actor):
    who = f"{after.name} ({after.username})"
    entries = []
    if before.role_id != after.role_id:
        entries.append(("EMPLOYEE_ROLE_CHANGED", f"{who} role: {before.role.name} → {after.role.name}"))
    if before.department_id != after.department_id:
        old = before.department.name if before.department_id else "none"
        new = after.department.name if after.department_id else "none"
        entries.append(("EMPLOYEE_DEPARTMENT_CHANGED", f"{who} department: {old} → {new}"))
    if before.status != after.status:
        entries.append(("EMPLOYEE_ACTIVATED" if after.status == "active" else "EMPLOYEE_DEACTIVATED", f"{who} {after.status}"))
    fields = ("name", "username", "email", "mobile", "designation", "profile_image", "employee_code", "joining_date")
    changed = [field for field in fields if getattr(before, field) != getattr(after, field)]
    if changed:
        entries.append(("EMPLOYEE_UPDATED", f"{who} updated: {', '.join(changed)}"))
    for action, description in entries:
        _log(actor, action, after, description)


def _active_admin_guard(row, *, deactivating=False, new_role_id=None):
    if row.role.name != "admin" or row.status != "active":
        return
    if not deactivating and new_role_id == row.role_id:
        return
    if User.objects.filter(status="active", role__name="admin").count() <= 1:
        raise ValidationError("This is the last active admin — assign another admin first", code="LAST_ACTIVE_ADMIN")


def _close_sessions(user_id, reason):
    now = timezone.now()
    with transaction.atomic():
        sessions = list(Attendance.objects.select_for_update().filter(user_id=user_id, session_status="open"))
        for session in sessions:
            login_at = session.login_at
            if timezone.is_naive(login_at):
                login_at = timezone.make_aware(login_at, dt_timezone.utc)
            duration = max(0, int((now - login_at).total_seconds() // 60))
            Attendance.objects.filter(pk=session.id, user_id=user_id, session_status="open").update(
                logout_at=now,
                duration_minutes=duration,
                session_status="closed",
                notes=reason[:1000],
                updated_at=now,
            )


def update_user(user_id, data, actor):
    row = _get(user_id)
    before = copy.copy(row)
    _unique(data, exclude=user_id)
    _validate_refs(data)
    if data.get("role_id") and data["role_id"] != row.role_id:
        _active_admin_guard(row, new_role_id=data["role_id"])
        if actor.id == row.id:
            raise ValidationError("You cannot change your own role", code="CANNOT_CHANGE_OWN_ROLE")
    if data.get("status") == "inactive" and row.status != "inactive":
        if actor.id == row.id:
            raise ValidationError("You cannot deactivate your own account", code="CANNOT_DEACTIVATE_SELF")
        _active_admin_guard(row, deactivating=True)
    fields = {"name", "username", "email", "mobile", "designation", "profile_image", "joining_date", "status", "role_id", "department_id", "employee_code"}
    changes = {key: value for key, value in data.items() if key in fields}
    if not changes:
        return row
    before_status = row.status
    with transaction.atomic():
        for key, value in changes.items():
            setattr(row, key, value)
        row.updated_at = timezone.now()
        row.save(update_fields=[*changes, "updated_at"])
        after = _get(user_id)
        _audit_changes(before, after, actor)
        if before_status == "active" and after.status != "active":
            _close_sessions(user_id, "account deactivated")
    return after


def change_user_status(user_id, status, actor):
    row = _get(user_id)
    if row.status == status:
        return row
    return update_user(user_id, {"status": status}, actor)


def invite_user(data, actor):
    _unique({"email": data["email"], "employee_code": data.get("employee_code")})
    _validate_refs(data)
    role = Role.objects.get(pk=data["role_id"])
    if role.name == "admin":
        raise ValidationError("Use the protected administrator provisioning process to add another admin")
    employee_code = data.get("employee_code") or _next_employee_code()
    base = "".join(ch for ch in data["email"].split("@", 1)[0] if ch.isalnum() or ch in "._-")[:42] or "employee"
    username = base
    suffix = 1
    while User.objects.filter(username=username).exists():
        username = f"{base[:45]}{suffix}"
        suffix += 1
    random_password = secrets.token_urlsafe(48).encode("utf-8")
    rounds = int(__import__("os").environ.get("BCRYPT_SALT_ROUNDS", "12"))
    password_hash = bcrypt.hashpw(random_password[:72], bcrypt.gensalt(rounds=rounds)).decode("ascii")
    raw_token = secrets.token_urlsafe(32)
    now, expiry = timezone.now(), timezone.now() + timedelta(days=7)
    with transaction.atomic():
        row = User.objects.create(name=data["name"], username=username, email=data["email"], password_hash=password_hash, role_id=role.id, department_id=data.get("department_id"), designation=data.get("designation"), employee_code=employee_code, status="inactive", created_at=now, updated_at=now)
        AccountCredentialToken.objects.create(user_id=row.id, token_hash=hashlib.sha256(raw_token.encode()).hexdigest(), purpose="invitation", expires_at=expiry, created_at=now)
        _log(actor, "EMPLOYEE_INVITED", row, f"Invited {row.name} ({row.email})")
    return {"user": profile(_get(row.id)), "setupToken": raw_token, "expiresAt": expiry.isoformat()}


def issue_password_reset(user_id, actor):
    row = _get(user_id)
    token = secrets.token_urlsafe(32)
    now, expiry = timezone.now(), timezone.now() + timedelta(hours=1)
    with transaction.atomic():
        AccountCredentialToken.objects.filter(user_id=user_id, purpose="password_reset", consumed_at__isnull=True).update(consumed_at=now)
        AccountCredentialToken.objects.create(user_id=user_id, token_hash=hashlib.sha256(token.encode()).hexdigest(), purpose="password_reset", expires_at=expiry, created_at=now)
        _log(actor, "EMPLOYEE_PASSWORD_RESET_ISSUED", row, f"Password reset link issued for {row.name}")
    return {"resetToken": token, "expiresAt": expiry.isoformat()}
