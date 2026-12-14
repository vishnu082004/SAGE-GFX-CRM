"""Canonical department operations ported from department.service.js."""
from django.db import transaction
from django.db.models import Count, Q
from django.utils import timezone
from rest_framework.exceptions import NotFound, ValidationError

from apps.common.models import ActivityLog, Department, Task, User

DEPARTMENTS = ("SEO", "SMM", "Web Development", "Videography", "Video Editing")
CLOSED_TASKS = ("completed", "cancelled")
OPEN_PROJECTS = ("not_started", "in_progress", "pending_approval", "revision_required", "on_hold")


def serialize_department(row, stats=None, managers=None):
    stat = stats or {}
    total_tasks = stat.get("totalTasks", 0)
    completed_tasks = stat.get("completedTasks", 0)
    return {
        "id": row.id,
        "name": row.name,
        "description": row.description,
        "createdAt": row.created_at.isoformat() if row.created_at else None,
        "updatedAt": row.updated_at.isoformat() if row.updated_at else None,
        "employeeCount": getattr(row, "employee_count", 0),
        "projectCount": getattr(row, "project_count", 0),
        "activeProjectCount": getattr(row, "active_project_count", 0),
        "serviceCount": getattr(row, "service_count", 0),
        "totalTasks": total_tasks,
        "openTasks": stat.get("openTasks", 0),
        "inProgressTasks": stat.get("inProgressTasks", 0),
        "completedTasks": completed_tasks,
        "overdueTasks": stat.get("overdueTasks", 0),
        "completionRate": round((completed_tasks / total_tasks) * 100) if total_tasks else 0,
        "managers": managers or [],
    }


def _query(search=None):
    rows = Department.objects.filter(name__in=DEPARTMENTS)
    if search:
        rows = rows.filter(name__icontains=search)
    return rows.annotate(
        employee_count=Count("user", filter=Q(user__status="active", user__registration_status="approved"), distinct=True),
        project_count=Count("project", distinct=True),
        active_project_count=Count("project", filter=Q(project__status__in=OPEN_PROJECTS), distinct=True),
        service_count=Count("service", distinct=True),
    )


def _task_stats_by_department(dept_ids):
    if not dept_ids:
        return {}
    today = timezone.localdate()
    stats = {
        did: {"totalTasks": 0, "openTasks": 0, "inProgressTasks": 0, "completedTasks": 0, "overdueTasks": 0}
        for did in dept_ids
    }
    rows = (
        Task.objects.filter(Q(department_id__in=dept_ids) | Q(assignee__department_id__in=dept_ids))
        .values("status", "due_date", "department_id", "assignee__department_id")
    )
    for row in rows:
        did = row["department_id"] if row["department_id"] in stats else row["assignee__department_id"]
        bucket = stats.get(did)
        if not bucket:
            continue
        bucket["totalTasks"] += 1
        status_val = row["status"]
        if status_val == "completed":
            bucket["completedTasks"] += 1
        elif status_val not in CLOSED_TASKS:
            bucket["openTasks"] += 1
            if status_val == "in_progress":
                bucket["inProgressTasks"] += 1
            if row["due_date"] and row["due_date"] < today:
                bucket["overdueTasks"] += 1
    return stats


def _managers_by_department(dept_ids):
    if not dept_ids:
        return {}
    grouped = {did: [] for did in dept_ids}
    rows = (
        User.objects.filter(
            department_id__in=dept_ids,
            role__name="department_manager",
            status="active",
            registration_status="approved",
        )
        .order_by("name")
        .values("id", "name", "designation", "department_id")
    )
    for row in rows:
        grouped[row["department_id"]].append({
            "id": row["id"],
            "name": row["name"],
            "designation": row["designation"],
        })
    return grouped


def list_departments(search=None):
    rows = sorted(list(_query(search)), key=lambda row: DEPARTMENTS.index(row.name))
    dept_ids = [row.id for row in rows]
    task_stats = _task_stats_by_department(dept_ids)
    managers = _managers_by_department(dept_ids)
    for row in rows:
        row._dept_stats = task_stats.get(row.id, {})
        row._dept_managers = managers.get(row.id, [])
    return rows


def get_department(department_id):
    try:
        row = _query().get(pk=department_id)
    except Department.DoesNotExist as exc:
        raise NotFound("Department not found") from exc
    row._dept_stats = _task_stats_by_department([row.id]).get(row.id, {})
    row._dept_managers = _managers_by_department([row.id]).get(row.id, [])
    return row


def _record(actor, action, row, description):
    ActivityLog.objects.create(
        user_id=actor.id, action=action, entity_type="department", entity_id=row.id,
        description=description[:255], created_at=timezone.now(),
    )


def create_department(data, actor):
    name = data["name"]
    if Department.objects.filter(name=name).exists():
        raise ValidationError({"name": [f'A department named "{name}" already exists']}, code="DUPLICATE_NAME")
    now = timezone.now()
    with transaction.atomic():
        row = Department.objects.create(name=name, description=data.get("description"), created_at=now, updated_at=now)
        _record(actor, "DEPARTMENT_CREATED", row, f'Created department "{name}"')
    return get_department(row.id)


def update_department(department_id, data, actor):
    row = get_department(department_id)
    if "name" in data and data["name"] != row.name:
        raise ValidationError({"name": ["Official department names cannot be changed"]}, code="INVALID_DEPARTMENT")
    if data.get("name") and Department.objects.filter(name=data["name"]).exclude(pk=department_id).exists():
        raise ValidationError({"name": [f'A department named "{data["name"]}" already exists']}, code="DUPLICATE_NAME")
    with transaction.atomic():
        if "description" in data:
            row.description = data["description"]
        row.updated_at = timezone.now()
        row.save(update_fields=["description", "updated_at"])
        if "description" in data:
            _record(actor, "DEPARTMENT_UPDATED", row, f'Updated department "{row.name}": description')
    return get_department(department_id)
