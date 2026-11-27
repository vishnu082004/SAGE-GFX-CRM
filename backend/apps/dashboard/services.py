"""Role-aware dashboard summaries based on the existing dashboard services."""
from datetime import date, timedelta

from django.db.models import Count, Q
from django.utils import timezone

from apps.common.models import ActivityLog, Client, Communication, Content, Department, Project, Task, User

OPEN_TASKS = ("to_do", "in_progress", "waiting", "pending_approval", "revision_required")
PENDING_TASKS = ("to_do", "waiting", "pending_approval", "revision_required")
ACTIVE_PROJECTS = ("not_started", "in_progress", "pending_approval", "revision_required")
AWAITING_CONTENT = ("plan_review", "smm_review", "final_review")
LIMIT = 20


def _task(row, compact=True):
    result = {
        "id": row.id, "taskCode": row.task_code, "title": row.title,
        "status": row.status, "priority": row.priority,
        "startDate": row.start_date.isoformat() if row.start_date else None,
        "dueDate": row.due_date.isoformat() if row.due_date else None,
        "dueTime": row.due_time.strftime("%H:%M") if row.due_time else None,
        "completedAt": row.completed_at.isoformat() if row.completed_at else None,
        "updatedAt": row.updated_at.isoformat() if row.updated_at else None,
        "client": {"id": row.client_id, "name": row.client.name} if row.client_id else None,
        "project": {"id": row.project_id, "name": row.project.name} if row.project_id else None,
        "commentCount": getattr(row, "comment_count", 0),
    }
    if not compact:
        result["assignee"] = {"id": row.assignee_id, "name": row.assignee.name} if row.assignee_id else None
        result["createdBy"] = {"id": row.created_by_id, "name": row.created_by.name} if row.created_by_id else None
    return result


def my_dashboard(user_id, today):
    open_rows = list(Task.objects.filter(assignee_id=user_id).exclude(status__in=("completed", "cancelled")).select_related("client", "project").annotate(comment_count=Count("taskcomment", distinct=True)))
    rank = {"urgent": 4, "high": 3, "medium": 2, "low": 1}
    open_rows.sort(key=lambda r: (-rank.get(r.priority, 0), r.due_date or date.max, r.due_time or timezone.datetime.max.time(), r.id))
    due = [r for r in open_rows if r.due_date == today]
    overdue = [r for r in open_rows if r.due_date and r.due_date < today]
    upcoming = [r for r in open_rows if r.due_date and today < r.due_date <= today + timedelta(days=7)]
    high = [r for r in open_rows if r.priority in ("high", "urgent")]
    pending = [r for r in open_rows if r.status in PENDING_TASKS]
    progress = [r for r in open_rows if r.status == "in_progress"]
    completed = Task.objects.filter(assignee_id=user_id, status="completed", completed_at__gte=timezone.make_aware(timezone.datetime.combine(today - timedelta(days=7), timezone.datetime.min.time()))).select_related("client", "project").annotate(comment_count=Count("taskcomment", distinct=True)).order_by("-completed_at")[:LIMIT]
    group = lambda rows: {"count": len(rows), "tasks": [_task(row) for row in rows[:LIMIT]]}
    return {
        "today": today.isoformat(),
        "summary": {"pending": len(pending), "inProgress": len(progress), "dueToday": len(due), "overdue": len(overdue), "total": len(open_rows)},
        "dueToday": group(due), "overdue": group(overdue), "highPriority": group(high), "pending": group(pending),
        "upcoming": {**group(upcoming), "days": 7},
        "recentlyCompleted": {"count": len(completed), "days": 7, "tasks": [_task(row) for row in completed]},
    }


def admin_dashboard(today):
    today = today or timezone.localdate()
    month_start = today.replace(day=1)
    open_rows = Task.objects.exclude(status__in=("completed", "cancelled"))
    active_clients = Client.objects.filter(status="active").count()
    active_projects = Project.objects.filter(status__in=ACTIVE_PROJECTS).count()
    completed_projects = Project.objects.filter(status="completed").count()
    pending_tasks = Task.objects.filter(status__in=PENDING_TASKS).count()
    overdue = open_rows.filter(due_date__lt=today).count()
    due_today = open_rows.filter(due_date=today).count()
    pending_approval_tasks = Task.objects.filter(status="pending_approval").count()
    pending_approval_content = Content.objects.filter(status__in=AWAITING_CONTENT).count()
    active_users = list(User.objects.filter(status="active").select_related("role", "department").order_by("name"))
    due_tasks = list(open_rows.filter(due_date=today).select_related("client", "project", "assignee", "created_by").order_by("id"))
    upcoming_tasks = list(open_rows.filter(due_date__gt=today, due_date__lte=today + timedelta(days=7)).select_related("client", "project", "assignee", "created_by").order_by("due_date", "id")[:LIMIT])
    upcoming_projects = list(Project.objects.filter(status__in=ACTIVE_PROJECTS, end_date__gte=today, end_date__lte=today + timedelta(days=14)).select_related("client").order_by("end_date", "id")[:LIMIT])
    approval_tasks = list(Task.objects.filter(status="pending_approval").select_related("client", "project", "assignee", "created_by").order_by("updated_at")[:LIMIT])
    approval_content = list(Content.objects.filter(status__in=AWAITING_CONTENT).select_related("client", "assigned_to", "designer").order_by("updated_at")[:LIMIT])
    recent = list(ActivityLog.objects.order_by("-created_at")[:12].values("id", "action", "entity_type", "entity_id", "description", "created_at"))
    depts = list(Department.objects.order_by("name"))
    dept_rows = {d.id: {"id": d.id, "name": d.name, "employees": 0, "totalTasks": 0, "pendingTasks": 0, "completedTasks": 0, "openTasks": 0, "inProgress": 0, "overdue": 0, "dueToday": 0, "completedThisMonth": 0, "activeProjects": 0} for d in depts}
    unassigned = {"id": None, "name": "No department", "employees": 0, "totalTasks": 0, "pendingTasks": 0, "completedTasks": 0, "openTasks": 0, "inProgress": 0, "overdue": 0, "dueToday": 0, "completedThisMonth": 0, "activeProjects": 0}
    get_dept = lambda did: dept_rows.get(did, unassigned) if did else unassigned
    for u in active_users:
        get_dept(u.department_id)["employees"] += 1
    task_rows = Task.objects.select_related("assignee").all().values("status", "due_date", "department_id", "assignee__department_id")
    for row in task_rows:
        did = row["assignee__department_id"] if row["assignee__department_id"] else row["department_id"]
        d = get_dept(did)
        d["totalTasks"] += 1
        d["pendingTasks"] += row["status"] in PENDING_TASKS
        d["completedTasks"] += row["status"] == "completed"
        is_open = row["status"] not in ("completed", "cancelled")
        d["openTasks"] += is_open
        d["inProgress"] += row["status"] == "in_progress"
        d["overdue"] += bool(is_open and row["due_date"] and row["due_date"] < today)
        d["dueToday"] += bool(is_open and row["due_date"] == today)
    for row in Task.objects.filter(status="completed", completed_at__date__gte=month_start).select_related("assignee").values("department_id", "assignee__department_id"):
        did = row["assignee__department_id"] or row["department_id"]
        get_dept(did)["completedThisMonth"] += 1
    for row in Project.objects.filter(status__in=ACTIVE_PROJECTS).values("department_id"):
        get_dept(row["department_id"])["activeProjects"] += 1
    dept_overview = list(dept_rows.values()) + [unassigned]
    dept_overview = [d for d in dept_overview if d["id"] is not None or any(v for k, v in d.items() if k not in ("id", "name"))]
    workload = {u.id: {"id": u.id, "name": u.name, "designation": u.designation, "department": u.department.name if u.department_id else None, "role": u.role.name, "open": 0, "pending": 0, "inProgress": 0, "overdue": 0, "dueToday": 0, "completedThisMonth": 0} for u in active_users}
    unassigned_count = 0
    for row in Task.objects.exclude(status__in=("completed", "cancelled")).values("assignee_id", "status", "due_date"):
        if not row["assignee_id"]:
            unassigned_count += 1
            continue
        person = workload.get(row["assignee_id"])
        if not person:
            continue
        person["open"] += 1
        person["pending"] += row["status"] in PENDING_TASKS
        person["inProgress"] += row["status"] == "in_progress"
        person["overdue"] += bool(row["due_date"] and row["due_date"] < today)
        person["dueToday"] += row["due_date"] == today
    for row in Task.objects.filter(status="completed", completed_at__date__gte=month_start).values("assignee_id"):
        if row["assignee_id"] in workload:
            workload[row["assignee_id"]]["completedThisMonth"] += 1
    workload_rows = sorted(workload.values(), key=lambda r: (-r["open"], -r["overdue"], r["name"].lower()))
    tasks_on_inactive = Task.objects.exclude(status__in=("completed", "cancelled")).filter(assignee__status="inactive").count()
    return {
        "today": today.isoformat(), "generatedAt": timezone.now().isoformat(),
        "kpis": {"totalClients": Client.objects.count(), "activeClients": active_clients, "activeProjects": active_projects, "totalTasks": Task.objects.count(), "pendingTasks": pending_tasks, "overdueTasks": overdue, "tasksDueToday": due_today, "pendingApprovals": pending_approval_tasks + pending_approval_content, "pendingApprovalTasks": pending_approval_tasks, "pendingApprovalContent": pending_approval_content, "activeEmployees": len(active_users), "completedProjects": completed_projects},
        "todaysTasks": {"count": len(due_tasks), "tasks": [_task(row, compact=False) for row in due_tasks[:LIMIT]]},
        "upcomingDeadlines": {"days": 7, "tasks": [_task(row, compact=False) for row in upcoming_tasks], "projectDays": 14, "projects": [{"id": p.id, "projectCode": p.project_code, "name": p.name, "status": p.status, "priority": p.priority, "endDate": p.end_date.isoformat(), "client": {"id": p.client_id, "name": p.client.name}} for p in upcoming_projects]},
        "pendingApprovals": {"tasks": [_task(row, compact=False) for row in approval_tasks], "content": [{"topic": c.content_topic, "platform": c.platform, "status": c.status, "contentDate": c.content_date.isoformat() if c.content_date else None, "finalDeadline": c.final_deadline.isoformat() if c.final_deadline else None, "updatedAt": c.updated_at.isoformat(), "client": {"id": c.client_id, "name": c.client.name} if c.client_id else None, "assignedTo": {"id": c.assigned_to_id, "name": c.assigned_to.name} if c.assigned_to_id else None, "designer": {"id": c.designer_id, "name": c.designer.name} if c.designer_id else None} for c in approval_content]},
        "recentActivity": [{**r, "createdAt": r.pop("created_at").isoformat()} for r in recent],
        "departmentOverview": dept_overview, "employeeWorkload": workload_rows,
        "unassignedOpenTasks": unassigned_count, "openTasksOnInactiveEmployees": tasks_on_inactive,
    }
