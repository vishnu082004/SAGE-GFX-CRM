"""Monthly employee, client and department reports from CRM records."""
import calendar
from datetime import date, datetime, time, timezone as dt_timezone

from django.db.models import Q
from django.utils import timezone
from rest_framework.exceptions import NotFound, ValidationError

from apps.common.models import Attendance, Client, Communication, Content, Department, Project, ProjectMember, Revision, Task, User

DONE = {"completed", "cancelled"}
OPEN = {"to_do", "waiting", "pending_approval", "revision_required", "in_progress"}


def build_performance(params, employee_id=None):
    """Return a transparent monthly task score and timing breakdown per employee."""
    month_str, start, end, label = _period(params)
    department_id = params.get("departmentId")
    employees = User.objects.select_related("department", "role").filter(registration_status="approved").exclude(role__name__iexact="admin")
    if employee_id:
        employees = User.objects.select_related("department", "role").filter(pk=employee_id)
    if department_id:
        if not str(department_id).isdigit() or int(department_id) < 1:
            raise ValidationError({"departmentId": "Choose a valid team"})
        employees = employees.filter(department_id=int(department_id))

    now = timezone.now()
    results = []
    for employee in employees.order_by("name"):
        rows = list(_month_tasks(Task.objects.filter(assignee_id=employee.id), start, end, {}).select_related("department", "project"))
        rows = [task for task in rows if task.status != "cancelled"]
        early = on_time = late = 0
        overdue_open = 0
        task_rows = []
        punctuality_assessed = 0
        punctuality_success = 0
        for task in rows:
            due_at = None
            if task.due_date:
                due_at = timezone.make_aware(datetime.combine(task.due_date, task.due_time or time.max), timezone.get_current_timezone())
            timing = "no_deadline"
            timing_delta = None
            if task.status == "completed":
                if due_at and task.completed_at:
                    seconds = (due_at - task.completed_at).total_seconds()
                    timing = "early" if seconds > 0 else "on_time" if seconds == 0 else "late"
                    timing_delta = round(abs(seconds) / 60)
                    punctuality_assessed += 1
                    if seconds >= 0:
                        punctuality_success += 1
                    if timing == "early": early += 1
                    elif timing == "on_time": on_time += 1
                    else: late += 1
                elif not due_at:
                    timing = "completed"
            elif due_at and due_at < now:
                timing = "overdue_open"
                overdue_open += 1
                punctuality_assessed += 1
            elif task.status != "completed":
                timing = "in_progress" if task.status == "in_progress" else "open"

            task_rows.append({
                "id": task.id, "title": task.title, "taskCode": task.task_code,
                "status": task.status, "dueDate": task.due_date.isoformat() if task.due_date else None,
                "dueTime": task.due_time.strftime("%H:%M") if task.due_time else None,
                "completedAt": task.completed_at.isoformat() if task.completed_at else None,
                "timing": timing, "timingMinutes": timing_delta,
                "client": task.client.name if task.client_id else None,
                "project": task.project.name if task.project_id else None,
            })

        total = len(rows)
        completed_count = sum(task.status == "completed" for task in rows)
        completion_rate = round(completed_count * 100 / total) if total else 0
        punctuality_rate = round(punctuality_success * 100 / punctuality_assessed) if punctuality_assessed else 100
        score = round(completion_rate * 0.6 + punctuality_rate * 0.4) if total else 0
        member_projects = list(ProjectMember.objects.filter(user_id=employee.id).select_related("project", "project__client"))
        project_map = {row.project_id: row.project for row in member_projects}
        for task in rows:
            if task.project_id and task.project_id not in project_map:
                project_map[task.project_id] = task.project
        project_rows = [{
            "id": project.id, "name": project.name,
            "client": project.client.name if project.client_id else None,
            "status": project.status,
            "completedAt": project.completed_at.isoformat() if project.completed_at else None,
        } for project in project_map.values()]
        projects_completed = sum(
            project.status == "completed" and project.completed_at is not None
            and start <= project.completed_at.date() < end
            for project in project_map.values()
        )
        results.append({
            "employee": {"id": employee.id, "name": employee.name, "employeeCode": employee.employee_code,
                         "designation": employee.designation,
                         "department": employee.department.name if employee.department_id else None,
                         "departmentId": employee.department_id, "status": employee.status},
            "score": score, "total": total, "completed": completed_count,
            "completionRate": completion_rate, "early": early, "onTime": on_time,
            "late": late, "overdueOpen": overdue_open,
            "punctualityRate": punctuality_rate, "tasks": task_rows,
            "projectsCompleted": projects_completed, "projects": project_rows,
        })
    results.sort(key=lambda row: (-row["score"], -row["completed"], row["employee"]["name"].lower()))
    assessed = [row for row in results if row["total"]]
    score_tiers = {
        "excellent": sum(row["score"] >= 85 for row in assessed),
        "steady": sum(75 <= row["score"] < 85 for row in assessed),
        "needsSupport": sum(row["score"] < 75 for row in assessed),
    }
    if employee_id:
        employee = results[0] if results else None
        return {"period": {"month": month_str, "label": label}, "employee": employee}
    teams = []
    for department in Department.objects.order_by("name"):
        team_rows = [row for row in results if row["employee"]["departmentId"] == department.id]
        team_assessed = [row for row in team_rows if row["total"]]
        teams.append({
            "id": department.id, "name": department.name,
            "averageScore": round(sum(row["score"] for row in team_assessed) / len(team_assessed)) if team_assessed else None,
            "employees": len(team_rows), "completed": sum(row["completed"] for row in team_rows),
            "early": sum(row["early"] for row in team_rows),
            "late": sum(row["late"] for row in team_rows),
            "overdueOpen": sum(row["overdueOpen"] for row in team_rows),
        })
    if not department_id:
        return {
            "period": {"month": month_str, "label": label},
            "summary": {"teams": len(teams), "employees": len(results), "scoreTiers": score_tiers},
            "teams": teams, "employeesData": results,
        }
    return {
        "period": {"month": month_str, "label": label},
        "team": next((team for team in teams if team["id"] == int(department_id)), None),
        "teams": teams,
        "summary": {
            "employees": len(results), "averageScore": round(sum(row["score"] for row in assessed) / len(assessed)) if assessed else 0,
            "completed": sum(row["completed"] for row in results), "early": sum(row["early"] for row in results),
            "late": sum(row["late"] for row in results), "overdueOpen": sum(row["overdueOpen"] for row in results),
        },
        "employeesData": results,
    }


def _period(params):
    raw = params.get("month")
    if raw in (None, ""):
        today = timezone.localdate()
        raw = f"{today.year:04d}-{today.month:02d}"
    try:
        year, month = map(int, raw.split("-"))
        if len(raw) != 7 or not 2000 <= year <= 2100 or not 1 <= month <= 12:
            raise ValueError
    except (AttributeError, ValueError):
        raise ValidationError({"month": "Use a valid month in YYYY-MM format"})
    start = date(year, month, 1)
    end = date(year + (month == 12), 1 if month == 12 else month + 1, 1)
    return raw, start, end, f"{calendar.month_name[month]} {year}"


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
    month_str, start, end, label = _period(params)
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
        return {"type": kind, "period": {"month": month_str, "label": label}, "filters": {},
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
        return {"type": kind, "period": {"month": month_str, "label": label}, "filters": {},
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
    return {"type": kind, "period": {"month": month_str, "label": label}, "filters": {},
            "subject": {"id": subject.id, "name": subject.name},
            "summary": {"tasks": task_summary, "employees": len(employees), "clients": len(client_ids), "unassignedTasks": sum(t.assignee_id is None for t in tasks)},
            "employeeWorkload": employee_workload, "clientWorkload": client_workload, "tasks": task_data}
