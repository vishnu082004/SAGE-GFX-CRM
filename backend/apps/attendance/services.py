"""Attendance summaries using the existing attendance and users tables."""
import calendar
import os
import re
from datetime import date, datetime, time, timedelta, timezone as dt_timezone
from zoneinfo import ZoneInfo

from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework.exceptions import NotFound, ValidationError

from apps.common.models import ActivityLog, Attendance, User


def business_date_key(instant=None):
    instant = instant or timezone.now()
    zone = ZoneInfo(os.environ.get("BUSINESS_TIMEZONE", "Asia/Kolkata"))
    return instant.astimezone(zone).date()


def month_days(month):
    year, number = map(int, month.split("-"))
    count = calendar.monthrange(year, number)[1]
    return [date(year, number, day) for day in range(1, count + 1)]


def union_minutes(intervals):
    normalized = sorted((start, end) for start, end in intervals if start and end and end > start)
    if not normalized:
        return 0
    total, current_start, current_end = 0, *normalized[0]
    for start, end in normalized[1:]:
        if start > current_end:
            total += (current_end - current_start).total_seconds()
            current_start, current_end = start, end
        elif end > current_end:
            current_end = end
    total += (current_end - current_start).total_seconds()
    return int(total // 60)


def _session(row):
    return {"id": row.id, "loginAt": row.login_at, "logoutAt": row.logout_at, "durationMinutes": row.duration_minutes, "sessionStatus": row.session_status, "workDate": row.work_date, "notes": row.notes, "updatedAt": row.updated_at}


def _joined_key(user):
    if user.joining_date:
        return user.joining_date
    if user.created_at:
        return user.created_at.astimezone(ZoneInfo(os.environ.get("BUSINESS_TIMEZONE", "Asia/Kolkata"))).date()
    return None


def _day_summary(day, sessions, today, joined):
    now = timezone.now()
    worked = union_minutes([(s.login_at, s.logout_at or (now if s.session_status == "open" else s.login_at)) for s in sessions])
    if sessions:
        if any(s.session_status == "open" for s in sessions):
            state = "active"
        elif any(s.session_status == "auto_closed" for s in sessions):
            state = "missed_logout"
        else:
            state = "present"
    elif day > today:
        state = "upcoming"
    elif joined and day < joined:
        state = "not_joined"
    elif day.isoweekday() % 7 in {
        int(v) for v in os.environ.get("WEEKLY_OFF_DAYS", "0").split(",")
        if v.strip().isdigit() and 0 <= int(v) <= 6
    }:
        state = "off"
    elif day == today:
        state = "not_logged_in"
    else:
        state = "absent"
    logins = [s.login_at for s in sessions]
    logouts = [s.logout_at for s in sessions if s.logout_at]
    return {
        "date": day.isoformat(), "status": state, "sessionCount": len(sessions),
        "workedMinutes": worked,
        "firstLoginAt": min(logins) if logins else None,
        "lastLogoutAt": max(logouts) if logouts and not any(s.session_status == "open" for s in sessions) else None,
        "missedLogouts": sum(s.session_status == "auto_closed" for s in sessions),
        "sessions": [_session(s) for s in sessions],
    }


def _month_summary(days):
    present = sum(d["sessionCount"] > 0 for d in days)
    total = sum(d["workedMinutes"] for d in days)
    return {
        "presentDays": present, "absentDays": sum(d["status"] == "absent" for d in days),
        "offDays": sum(d["status"] == "off" for d in days),
        "missedLogoutDays": sum(d["status"] == "missed_logout" for d in days),
        "missedLogouts": sum(d["missedLogouts"] for d in days), "totalMinutes": total,
        "averageMinutesPerDay": round(total / present) if present else 0,
    }


def _public_user(user):
    return {"id": user.id, "name": user.name, "employeeCode": user.employee_code, "designation": user.designation, "status": user.status, "department": {"id": user.department_id, "name": user.department.name} if user.department_id else None}


def _get_user(user_id):
    try:
        return User.objects.select_related("department").get(pk=user_id)
    except User.DoesNotExist as exc:
        raise NotFound("Employee not found") from exc


def _sessions_for(user_id, days):
    return list(Attendance.objects.filter(user_id=user_id, work_date__range=(days[0], days[-1])).order_by("login_at"))


def _session_lifetime():
    raw = os.environ.get("JWT_EXPIRES_IN", "8h").strip()
    match = re.fullmatch(r"(\d+(?:\.\d+)?)(ms|s|m|h|d|w|y)?", raw)
    if not match:
        return timedelta(hours=8)
    amount, unit = float(match.group(1)), match.group(2) or "ms"
    return timedelta(seconds=amount * {"ms": .001, "s": 1, "m": 60, "h": 3600, "d": 86400, "w": 604800, "y": 31536000}[unit])


def close_stale_sessions(user_id=None):
    now, lifetime = timezone.now(), _session_lifetime()
    rows = Attendance.objects.filter(session_status="open", login_at__lt=now - lifetime)
    if user_id:
        rows = rows.filter(user_id=user_id)
    for row in rows.iterator():
        logout = min(max(row.updated_at, row.login_at), row.login_at + lifetime)
        with transaction.atomic():
            updated = Attendance.objects.filter(pk=row.id, session_status="open").update(
                logout_at=logout,
                duration_minutes=max(0, int((logout-row.login_at).total_seconds() // 60)),
                session_status="auto_closed",
                notes="Auto-closed: no logout was recorded. Logout time set to the last recorded activity.",
                updated_at=now,
            )
            if updated:
                ActivityLog.objects.create(user_id=None, action="ATTENDANCE_AUTO_CLOSED", entity_type="attendance", entity_id=row.id, description=f"Missed logout: {row.user.name}'s session was auto-closed after {max(0, int((logout-row.login_at).total_seconds() // 60))} min (last activity)", created_at=now)


def my_today(user_id):
    close_stale_sessions(user_id)
    day = business_date_key()
    rows = list(Attendance.objects.filter(user_id=user_id, work_date=day).order_by("login_at"))
    result = _day_summary(day, rows, day, None)
    result.pop("sessions")
    result["sessions"] = [_session(r) for r in rows]
    return result


def user_month(user_id, month):
    close_stale_sessions(user_id)
    user = _get_user(user_id)
    days = month_days(month)
    rows = _sessions_for(user_id, days)
    grouped = {}
    for row in rows:
        grouped.setdefault(row.work_date, []).append(row)
    today = business_date_key()
    summaries = [_day_summary(day, grouped.get(day, []), today, _joined_key(user)) for day in days]
    return {"user": _public_user(user), "month": month, "summary": _month_summary(summaries), "days": list(reversed(summaries))}


def daily(date_value, department_id=None):
    close_stale_sessions()
    active_users = User.objects.filter(status="active")
    session_ids = set(Attendance.objects.filter(work_date=date_value).values_list("user_id", flat=True))
    users = User.objects.select_related("department").filter(Q(status="active") | Q(id__in=session_ids))
    if department_id:
        users = users.filter(department_id=department_id)
    users = list(users.order_by("name"))
    all_sessions = list(Attendance.objects.filter(work_date=date_value).order_by("login_at"))
    grouped = {}
    for row in all_sessions:
        grouped.setdefault(row.user_id, []).append(row)
    today = business_date_key()
    rows = []
    for user in users:
        own = grouped.get(user.id, [])
        summary = _day_summary(date_value, own, today, _joined_key(user))
        summary["user"] = _public_user(user)
        summary["sessions"] = [_session(s) for s in own]
        rows.append(summary)
    count = lambda state: sum(row["status"] == state for row in rows)
    return {"date": date_value.isoformat(), "summary": {"employees": len(rows), "present": sum(r["sessionCount"] > 0 for r in rows), "active": count("active"), "absent": count("absent") + count("not_logged_in"), "missedLogout": count("missed_logout"), "totalMinutes": sum(r["workedMinutes"] for r in rows)}, "rows": rows}


def monthly(month, department_id=None):
    close_stale_sessions()
    days = month_days(month)
    all_sessions = list(Attendance.objects.filter(work_date__range=(days[0], days[-1])).order_by("login_at"))
    ids = {row.user_id for row in all_sessions}
    users = User.objects.select_related("department").filter(Q(status="active") | Q(id__in=ids))
    if department_id:
        users = users.filter(department_id=department_id)
    by_user_day = {}
    for row in all_sessions:
        by_user_day.setdefault((row.user_id, row.work_date), []).append(row)
    today, result = business_date_key(), []
    for user in users.order_by("name"):
        daily_rows = [_day_summary(day, by_user_day.get((user.id, day), []), today, _joined_key(user)) for day in days]
        result.append({"user": _public_user(user), **_month_summary(daily_rows)})
    return {"month": month, "rows": result}


def sessions(query):
    close_stale_sessions()
    rows = Attendance.objects.select_related("user").all()
    if query.get("userId"):
        rows = rows.filter(user_id=query["userId"])
    if query.get("status"):
        rows = rows.filter(session_status=query["status"])
    if query.get("from"):
        rows = rows.filter(work_date__gte=query["from"])
    if query.get("to"):
        rows = rows.filter(work_date__lte=query["to"])
    page, limit = query.get("page", 1), query.get("limit", 25)
    total = rows.count()
    selected = rows.order_by("-login_at")[(page - 1) * limit:page * limit]
    values = []
    for row in selected:
        value = _session(row)
        value["user"] = {"id": row.user_id, "name": row.user.name, "employeeCode": row.user.employee_code}
        values.append(value)
    return {"sessions": values, "pagination": {"page": page, "limit": limit, "total": total, "totalPages": max(1, (total + limit - 1) // limit), "hasPrev": page > 1, "hasNext": page * limit < total}}


def correct_session(session_id, values, actor):
    try:
        row = Attendance.objects.select_related("user").get(pk=session_id)
    except Attendance.DoesNotExist as exc:
        raise NotFound("Session not found") from exc
    raw = values["logoutAt"]
    try:
        logout = datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError as exc:
        raise ValidationError({"logoutAt": ["logoutAt must be a valid date-time"]}) from exc
    if timezone.is_naive(logout):
        logout = timezone.make_aware(logout, dt_timezone.utc)
    now = timezone.now()
    if logout <= row.login_at or logout > now or logout - row.login_at > timedelta(hours=24):
        raise ValidationError("Logout time is invalid", code="INVALID_LOGOUT_TIME")
    previous = row.logout_at.isoformat() if row.logout_at else "none"
    audit = f"Corrected by {actor.profile['name']} on {now.isoformat()} (was {row.session_status}, logout {previous})."
    with transaction.atomic():
        row.logout_at = logout
        row.duration_minutes = max(0, int((logout - row.login_at).total_seconds() // 60))
        row.session_status = "closed"
        row.notes = " ".join(part for part in (values.get("notes"), audit) if part)[:2000]
        row.updated_at = now
        row.save(update_fields=["logout_at", "duration_minutes", "session_status", "notes", "updated_at"])
        ActivityLog.objects.create(user_id=actor.id, action="ATTENDANCE_CORRECTED", entity_type="attendance", entity_id=row.id, description=f"Corrected {row.user.name}'s logout: {previous} → {logout.isoformat()} ({row.duration_minutes} min)", created_at=now)
    return _session(row)
