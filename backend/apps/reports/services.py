"""Monthly employee, client and department reports from CRM records."""
import calendar
from datetime import date, datetime, time, timezone as dt_timezone

from django.db.models import Q
from django.utils import timezone
from rest_framework.exceptions import NotFound, ValidationError

from apps.common.models import Attendance, Client, Communication, Content, Department, Project, ProjectMember, Revision, Task, User

DONE = {"completed", "cancelled"}
OPEN = {"to_do", "waiting", "pending_approval", "revision_required", "in_progress"}


def _period(params):
    raw = params.get("month")
    try:
        year, month = map(int, raw.split("-"))
        if len(raw) != 7 or not 2000 <= year <= 2100 or not 1 <= month <= 12:
            raise ValueError
    except (AttributeError, ValueError):
        raise ValidationError({"month": "Use a valid month in YYYY-MM format"})
    start = date(year, month, 1)
    end = date(year + (month == 12), 1 if month == 12 else month + 1, 1)
    return start, end, f"{calendar.month_name[month]} {year}"


def _month_tasks(rows, start, end, params):
    rows = rows.filter(Q(due_date__gte=start, due_date__lt=end) | Q(due_date__isnull=True, created_at__date__gte=start, created_at__date__lt=end))
    if params.get("status"):
        rows = rows.filter(status=params["status"])
    if params.get("projectId"):
        rows = rows.filter(project_id=params["projectId"])
    if params.get("clientId"):
        rows = rows.filter(client_id=params["clientId"])
    return rows.select_related("client", "project", "assignee").order_by("due_date", "id")


def _task_rows(rows):
    today = timezone.localdate()
    return [{
        "id": t.id, "taskCode": t.task_code, "title": t.title, "status": t.status, "priority": t.priority,
        "dueDate": t.due_date.isoformat() if t.due_date else None,
        "completedAt": t.completed_at.isoformat() if t.completed_at else None,
        "overdue": bool(t.due_date and t.due_date < today and t.status in OPEN),
        "client": {"id": t.client_id, "name": t.client.name} if t.client_id else None,
        "project": {"id": t.project_id, "name": t.project.name} if t.project_id else None,
        "assignee": {"id": t.assignee_id, "name": t.assignee.name, "employeeCode": t.assignee.employee_code} if t.assignee_id else None,
    } for t in rows]


def _task_summary(rows):
    total = len(rows)
    completed = sum(t.status == "completed" for t in rows)
    in_progress = sum(t.status == "in_progress" for t in rows)
    pending = sum(t.status in OPEN and t.status != "in_progress" for t in rows)
    overdue = sum(t["overdue"] for t in _task_rows(rows))
    return {"total": total, "completed": completed, "cancelled": sum(t.status == "cancelled" for t in rows), "pending": pending, "inProgress": in_progress,
            "overdue": overdue, "completionRate": round(completed * 100 / total) if total else 0}


def _date(value):
    return value.isoformat() if value else None


def _subject(kind, subject_id):
    model = {"employee": User, "client": Client, "department": Department}[kind]
    try:
        return model.objects.select_related("department", "role").get(pk=subject_id) if kind == "employee" else model.objects.get(pk=subject_id)
    except model.DoesNotExist as exc:
        raise NotFound(f"{kind.title()} not found") from exc


def report_options():
    return {
        "employees": [{"id": u.id, "name": u.name, "employeeCode": u.employee_code, "departmentId": u.department_id, "status": u.status} for u in User.objects.select_related("department").order_by("name")],
        "clients": [{"id": c.id, "name": c.name, "clientCode": c.client_code} for c in Client.objects.order_by("name")],
        "departments": [{"id": d.id, "name": d.name} for d in Department.objects.order_by("name")],
        "projects": [{"id": p.id, "name": p.name, "clientId": p.client_id} for p in Project.objects.order_by("name")],
    }


def build_report(kind, params):
    if kind not in {"employee", "client", "department"}:
        raise NotFound("Report type not found")
    key = {"employee": "employeeId", "client": "clientId", "department": "departmentId"}[kind]
    if not str(params.get(key, "")).isdigit() or int(params[key]) < 1:
        raise ValidationError({key: "A valid report subject is required"})
    subject = _subject(kind, int(params[key]))
    start, end, label = _period(params)
    base = {"employee": {"assignee_id": subject.id}, "client": {"client_id": subject.id}, "department": {"department_id": subject.id}}[kind]
    tasks = list(_month_tasks(Task.objects.filter(**base), start, end, params))
    task_data = _task_rows(tasks)
    task_summary = _task_summary(tasks)
    if kind == "employee":
        content_rows = list(Content.objects.filter(Q(assigned_to_id=subject.id) | Q(designer_id=subject.id), content_date__gte=start, content_date__lt=end).select_related("client").order_by("content_date", "id"))
        attendance_rows = list(Attendance.objects.filter(user_id=subject.id, work_date__gte=start, work_date__lt=end).order_by("work_date", "login_at"))
        days = {}
        for a in attendance_rows:
            item = days.setdefault(a.work_date.isoformat(), {"date": a.work_date.isoformat(), "status": "present", "firstLoginAt": a.login_at, "lastLogoutAt": a.logout_at, "workedMinutes": 0, "sessions": 0})
            item["firstLoginAt"] = min(item["firstLoginAt"], a.login_at)
            if a.logout_at and (not item["lastLogoutAt"] or a.logout_at > item["lastLogoutAt"]): item["lastLogoutAt"] = a.logout_at
            item["workedMinutes"] += a.duration_minutes or 0
            item["sessions"] += 1
            if a.session_status == "auto_closed": item["status"] = "missed_logout"
        clients = {}
        projects = {}
        for t in tasks:
            if t.client_id:
                clients.setdefault(t.client_id, {"id": t.client_id, "name": t.client.name, "tasks": 0, "content": 0})["tasks"] += 1
            if t.project_id:
                projects.setdefault(t.project_id, {"id": t.project_id, "name": t.project.name, "client": t.client.name if t.client_id else None, "status": t.project.status, "tasksInMonth": 0, "member": False})["tasksInMonth"] += 1
        for c in content_rows:
            if c.client_id:
                clients.setdefault(c.client_id, {"id": c.client_id, "name": c.client.name, "tasks": 0, "content": 0})["content"] += 1
        revisions = list(Revision.objects.filter(assigned_to_id=subject.id, created_at__date__gte=start, created_at__date__lt=end).select_related("content").order_by("created_at"))
        minutes = sum(a.duration_minutes or 0 for a in attendance_rows)
        content = [{"id": c.id, "topic": c.content_topic or "", "client": c.client.name if c.client_id else c.client_name, "contentDate": _date(c.content_date), "status": c.status, "approvalStatus": c.approval_status, "revisionCount": c.revision_count, "role": "Production" if c.designer_id == subject.id else "SMM owner"} for c in content_rows]
        return {"type": kind, "period": {"month": params["month"], "label": label}, "filters": {},
                "subject": {"id": subject.id, "name": subject.name, "employeeCode": subject.employee_code, "designation": subject.designation, "department": subject.department.name if subject.department_id else None, "role": subject.role.name, "status": subject.status},
                "summary": {"tasks": task_summary, "attendance": {"workingDays": len(days), "workingMinutes": minutes, "averageMinutesPerDay": round(minutes / len(days)) if days else 0}, "clients": len(clients), "projects": len(projects), "content": len(content), "revisions": len(revisions)},
                "tasks": task_data, "attendance": list(days.values()), "clients": list(clients.values()), "projects": list(projects.values()), "content": content,
                "revisions": [{"id": x.id, "revisionNumber": x.revision_number, "content": x.content.content_topic if x.content_id else "", "feedback": x.feedback or "", "status": x.status, "createdAt": x.created_at.isoformat()} for x in revisions]}
    if kind == "client":
        projects = list(Project.objects.filter(client_id=subject.id).select_related("department").order_by("name"))
        contents = list(Content.objects.filter(client_id=subject.id, content_date__gte=start, content_date__lt=end).order_by("content_date"))
        communications = list(Communication.objects.filter(client_id=subject.id, comm_date__gte=start, comm_date__lt=end).select_related("added_by").order_by("comm_date", "comm_time"))
        content_ids = [c.id for c in contents]
        task_ids = [t.id for t in tasks]
        revisions = list(Revision.objects.filter(Q(content_id__in=content_ids) | Q(task_id__in=task_ids), created_at__date__gte=start, created_at__date__lt=end).select_related("content", "task", "assigned_to").order_by("created_at"))
        team_ids = {t.assignee_id for t in tasks if t.assignee_id}
        team_ids.update(c.assigned_to_id for c in contents if c.assigned_to_id)
        team_ids.update(c.designer_id for c in contents if c.designer_id)
        team = list(User.objects.filter(pk__in=team_ids).order_by("name"))
        return {"type": kind, "period": {"month": params["month"], "label": label}, "filters": {},
                "subject": {"id": subject.id, "name": subject.name, "clientCode": subject.client_code},
                "summary": {"tasks": task_summary, "projects": {"total": len(projects)}, "content": {"total": len(contents), "approved": sum(c.approval_status == "approved" for c in contents), "published": sum(c.status == "published" for c in contents)}, "revisions": len(revisions), "team": len(team), "communications": {"total": len(communications)}},
                "projects": [{"id": p.id, "name": p.name, "status": p.status, "department": p.department.name if p.department_id else None, "endDate": _date(p.end_date), "tasksInMonth": sum(t.project_id == p.id for t in tasks)} for p in projects],
                "tasks": task_data,
                "content": [{"id": c.id, "topic": c.content_topic or "", "contentDate": _date(c.content_date), "status": c.status, "approvalStatus": c.approval_status, "publishedDate": _date(c.published_date), "revisionCount": c.revision_count} for c in contents],
                "revisions": [{"id": x.id, "revisionNumber": x.revision_number, "content": x.content.content_topic if x.content_id else (x.task.title if x.task_id else ""), "feedback": x.feedback or "", "status": x.status, "assignedTo": x.assigned_to.name if x.assigned_to_id else None, "createdAt": x.created_at.isoformat()} for x in revisions],
                "team": [{"id": u.id, "name": u.name, "roles": "Assignee / production", "tasks": sum(t.assignee_id == u.id for t in tasks), "content": sum(c.assigned_to_id == u.id or c.designer_id == u.id for c in contents)} for u in team],
                "communications": [{"id": c.id, "commDate": _date(c.comm_date), "commTime": c.comm_time.strftime("%H:%M") if c.comm_time else None, "commType": c.comm_type, "message": c.message or "", "addedBy": c.added_by.name if c.added_by_id else None, "followUpDate": _date(c.follow_up_date)} for c in communications]}
    employees = list(User.objects.filter(department_id=subject.id, status="active").order_by("name"))
    employee_workload = []
    for employee in employees:
        subset = [t for t in tasks if t.assignee_id == employee.id]
        stats = _task_summary(subset)
        employee_workload.append({"id": employee.id, "name": employee.name, "inDepartment": True, **stats})
    client_ids = {t.client_id for t in tasks if t.client_id}
    clients = list(Client.objects.filter(pk__in=client_ids).order_by("name"))
    client_workload = []
    for client in clients:
        stats = _task_summary([t for t in tasks if t.client_id == client.id])
        client_workload.append({"id": client.id, "name": client.name, **stats})
    return {"type": kind, "period": {"month": params["month"], "label": label}, "filters": {},
            "subject": {"id": subject.id, "name": subject.name},
            "summary": {"tasks": task_summary, "employees": len(employees), "clients": len(client_ids), "unassignedTasks": sum(t.assignee_id is None for t in tasks)},
            "employeeWorkload": employee_workload, "clientWorkload": client_workload, "tasks": task_data}
