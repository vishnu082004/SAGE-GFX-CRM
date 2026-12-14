"""Project access and CRUD translated from project.service.js."""
from django.db import transaction
from django.db.models import Count, Prefetch, Q
from django.utils import timezone
from rest_framework.exceptions import APIException, NotFound, ValidationError

from apps.common.models import ActivityLog, Client, ClientEditorAssignment, Department, Project, ProjectMember, Task, User
from apps.clients.services import serialize_client

OPEN_STATUSES = ("not_started", "in_progress", "pending_approval", "revision_required", "on_hold")


def _admin(actor):
    return actor.role.get("name", "").lower() == "admin"


def _scope(actor):
    if _admin(actor):
        return Q()
    profile = actor.profile
    role = (profile.get("role") or {}).get("name")
    dept_info = profile.get("department") or {}
    dept = dept_info.get("id")
    dept_name = (dept_info.get("name") or "").strip().lower()
    if dept_name == "smm":
        return Q(department_id=dept) | Q(members__user_id=actor.id) | Q(task__assignee_id=actor.id) | Q(created_by_id=actor.id)
    if role == "department_manager":
        return Q(department_id=dept) if dept else Q(pk=-1)
    scope = Q(members__user_id=actor.id) | Q(task__assignee_id=actor.id)
    if role == "employee" and (dept_name in ("video editing", "video & reel editing")):
        scope |= Q(client_id__in=ClientEditorAssignment.objects.filter(user_id=actor.id).values("client_id"))
    return scope


def _visible(actor):
    return Project.objects.filter(_scope(actor)).distinct()


def _get(project_id, actor):
    try:
        return _visible(actor).select_related("client", "department", "created_by").get(pk=project_id)
    except Project.DoesNotExist as exc:
        raise NotFound("Project not found") from exc


def _iso(value):
    return value.isoformat() if value else None


def serialize_project(
    row, *, compact=False, task_count=None, member_count=None,
    completed_count=None, task_status_summary=None, team=None,
):
    result = {
        "id": row.id, "projectCode": row.project_code, "name": row.name,
        "startDate": _iso(row.start_date), "endDate": _iso(row.end_date),
        "priority": row.priority, "status": row.status,
        "createdAt": _iso(row.created_at), "updatedAt": _iso(row.updated_at),
        "completedAt": _iso(row.completed_at),
        "description": row.description,
        "client": {"id": row.client.id, "name": row.client.name, "clientCode": row.client.client_code, "status": row.client.status},
        "department": {"id": row.department.id, "name": row.department.name} if row.department_id else None,
        "projectManager": {"id": row.project_manager_id, "name": row.project_manager.name} if row.project_manager_id else None,
        "createdBy": {"id": row.created_by.id, "name": row.created_by.name} if row.created_by_id else None,
    }
    if not compact:
        result["notes"] = row.notes
    if task_count is not None:
        result["taskCount"] = task_count
    if member_count is not None:
        result["memberCount"] = member_count
    if completed_count is not None:
        result["completedTaskCount"] = completed_count
    if task_status_summary is not None:
        result["remainingTaskCount"] = max(
            0, (task_count or 0) - task_status_summary.get("completed", 0) - task_status_summary.get("cancelled", 0)
        )
        result["taskStatusSummary"] = task_status_summary
    if team is not None:
        result["team"] = team
    result["isOverdue"] = bool(row.end_date and row.end_date < timezone.localdate() and row.status in OPEN_STATUSES)
    return result


def _log(actor, action, project, description):
    ActivityLog.objects.create(user_id=actor.id, action=action, entity_type="project", entity_id=project.id, description=description[:255], created_at=timezone.now())


def list_projects(query, actor):
    rows = _visible(actor).select_related("client", "department", "created_by").prefetch_related(
        Prefetch(
            "members",
            queryset=ProjectMember.objects.select_related("user", "user__department").order_by("assigned_at"),
        )
    )
    if query.get("search"):
        term = query["search"]
        rows = rows.filter(Q(name__icontains=term) | Q(project_code__icontains=term) | Q(client__name__icontains=term))
    for key, field in (("status", "status"), ("priority", "priority"), ("client_id", "client_id"), ("department_id", "department_id")):
        if query.get(key):
            rows = rows.filter(**{field: query[key]})
    if query.get("member_id"):
        rows = rows.filter(members__user_id=query["member_id"])
    if query.get("overdue"):
        rows = rows.filter(end_date__lt=timezone.localdate(), status__in=OPEN_STATUSES)
    sort_map = {"name": "name", "projectCode": "project_code", "status": "status", "priority": "priority", "startDate": "start_date", "endDate": "end_date", "createdAt": "created_at"}
    order = sort_map.get(query.get("sort_by"), "created_at")
    if query.get("sort_dir") == "desc":
        order = f"-{order}"
    page, limit = query.get("page", 1), query.get("limit", 20)
    total = rows.distinct().count()
    task_statuses = ("to_do", "in_progress", "waiting", "pending_approval", "revision_required", "completed", "cancelled")
    annotations = {
        f"task_status_{status}": Count("task", filter=Q(task__status=status), distinct=True)
        for status in task_statuses
    }
    rows = rows.annotate(
        task_count=Count("task", distinct=True),
        member_count=Count("members", distinct=True),
        completed_count=Count("task", filter=Q(task__status="completed"), distinct=True),
        **annotations,
    ).order_by(order, "id").distinct()
    selected = rows[(page - 1) * limit:page * limit]
    items = []
    for row in selected:
        summary = {status: getattr(row, f"task_status_{status}") for status in task_statuses}
        team = [{
            "id": member.user_id,
            "name": member.user.name,
            "designation": member.user.designation,
            "status": member.user.status,
            "department": member.user.department.name if member.user.department_id else None,
        } for member in row.members.all()]
        items.append(serialize_project(
            row, compact=True, task_count=row.task_count, member_count=row.member_count,
            completed_count=row.completed_count, task_status_summary=summary, team=team,
        ))
    return {"projects": items, "pagination": {"page": page, "limit": limit, "total": total, "totalPages": max(1, (total + limit - 1) // limit), "hasPrev": page > 1, "hasNext": page * limit < total}}


def project_options(actor, client_id=None):
    rows = _visible(actor)
    if client_id:
        rows = rows.filter(client_id=client_id)
    return list(rows.order_by("name").values("id", "name", "project_code", "status", "client_id"))


def _next_code():
    maximum = 0
    for value in Project.objects.filter(project_code__startswith="PRJ").values_list("project_code", flat=True):
        suffix = (value or "")[3:]
        if suffix.isdigit():
            maximum = max(maximum, int(suffix))
    return f"PRJ{maximum + 1:03d}"


def _validate_members(ids):
    ids = list(dict.fromkeys(ids or []))
    found = list(User.objects.filter(pk__in=ids).values("id", "name", "status"))
    missing = [uid for uid in ids if uid not in {u["id"] for u in found}]
    if missing:
        raise ValidationError(f"Unknown employee id(s): {', '.join(map(str, missing))}", code="INVALID_MEMBER")
    inactive = [u["name"] for u in found if u["status"] != "active"]
    if inactive:
        raise ValidationError(f"Inactive employees cannot be added: {', '.join(inactive)}", code="INACTIVE_MEMBER")
    return ids


def _sync_members(project, ids, actor):
    wanted = _validate_members(ids)
    existing = set(ProjectMember.objects.filter(project_id=project.id).values_list("user_id", flat=True))
    to_add, to_remove = set(wanted) - existing, existing - set(wanted)
    with transaction.atomic():
        if to_remove:
            ProjectMember.objects.filter(project_id=project.id, user_id__in=to_remove).delete()
        for user_id in to_add:
            ProjectMember.objects.create(project_id=project.id, user_id=user_id, assigned_at=timezone.now())
        if to_add or to_remove:
            _log(actor, "UPDATE_PROJECT_TEAM", project, f'Team of "{project.name}" updated: +{len(to_add)} / -{len(to_remove)}')


def create_project(data, actor):
    if not Client.objects.filter(pk=data["client_id"]).exists():
        raise ValidationError("Selected client does not exist", code="INVALID_CLIENT")
    if data.get("department_id") and not Department.objects.filter(pk=data["department_id"]).exists():
        raise ValidationError("Selected department does not exist", code="INVALID_DEPARTMENT")
    if data.get("start_date") and data.get("end_date") and data["end_date"] < data["start_date"]:
        raise ValidationError("End date cannot be before the start date", code="INVALID_DATE_RANGE")
    member_ids = _validate_members(data.get("member_ids", []))
    code = data.get("project_code") or _next_code()
    if Project.objects.filter(project_code=code).exists():
        raise ValidationError(f'Project code "{code}" is already taken', code="DUPLICATE_FIELD")
    now, status_value = timezone.now(), data.get("status", "not_started")
    fields = {key: value for key, value in data.items() if key in ("name", "client_id", "department_id", "project_manager_id", "start_date", "end_date", "description", "notes")}
    if fields.get("project_manager_id") and not User.objects.filter(pk=fields["project_manager_id"], status="active").exists():
        raise ValidationError("Selected project manager is not an active user", code="INVALID_PROJECT_MANAGER")
    with transaction.atomic():
        row = Project.objects.create(**fields, project_code=code, status=status_value, priority=data.get("priority", "medium"), created_by_id=actor.id, created_at=now, updated_at=now, completed_at=now if status_value == "completed" else None)
        for member_id in member_ids:
            ProjectMember.objects.create(project_id=row.id, user_id=member_id, assigned_at=now)
        row = _get(row.id, actor)
        _log(actor, "CREATE_PROJECT", row, f'Created project "{row.name}" for {row.client.name}')
    return row


def update_project(project_id, data, actor):
    row = _get(project_id, actor)
    values = {key: value for key, value in data.items() if key not in ("member_ids",)}
    if values.get("client_id") and not Client.objects.filter(pk=values["client_id"]).exists():
        raise ValidationError("Selected client does not exist", code="INVALID_CLIENT")
    if values.get("department_id") and not Department.objects.filter(pk=values["department_id"]).exists():
        raise ValidationError("Selected department does not exist", code="INVALID_DEPARTMENT")
    if values.get("project_manager_id") and not User.objects.filter(pk=values["project_manager_id"], status="active").exists():
        raise ValidationError("Selected project manager is not an active user", code="INVALID_PROJECT_MANAGER")
    start_date = values.get("start_date", row.start_date)
    end_date = values.get("end_date", row.end_date)
    if start_date and end_date and end_date < start_date:
        raise ValidationError("End date cannot be before the start date", code="INVALID_DATE_RANGE")
    code = values.get("project_code")
    if code and Project.objects.filter(project_code=code).exclude(pk=project_id).exists():
        raise ValidationError(f'Project code "{code}" is already taken', code="DUPLICATE_FIELD")
    before_status, before_client = row.status, row.client_id
    if data.get("member_ids") is not None:
        _validate_members(data["member_ids"])
    with transaction.atomic():
        for key, value in values.items():
            setattr(row, key, value)
        if "status" in values:
            row.completed_at = timezone.now() if row.status == "completed" else None
        row.updated_at = timezone.now()
        row.save()
        if row.client_id != before_client:
            Task.objects.filter(project_id=row.id).update(client_id=row.client_id)
        if "member_ids" in data:
            _sync_members(row, data["member_ids"], actor)
        if values:
            _log(actor, "PROJECT_STATUS_CHANGE" if row.status != before_status else "UPDATE_PROJECT", row, f'Status of "{row.name}" changed from {before_status} to {row.status}' if row.status != before_status else f'Updated project "{row.name}"')
    return _get(project_id, actor)


def set_members(project_id, member_ids, actor):
    project = _get(project_id, actor)
    _sync_members(project, member_ids, actor)
    rows = ProjectMember.objects.filter(project_id=project_id).select_related("user", "user__department").order_by("assigned_at")
    return [{"id": r.id, "roleInProject": r.role_in_project, "assignedAt": _iso(r.assigned_at), "user": {"id": r.user_id, "name": r.user.name, "designation": r.user.designation, "status": r.user.status, "department": {"id": r.user.department_id, "name": r.user.department.name} if r.user.department_id else None}} for r in rows]


def delete_project(project_id, actor):
    row = _get(project_id, actor)
    count = Task.objects.filter(project_id=project_id).count()
    if count:
        error = APIException(f'Cannot delete "{row.name}": it still has {count} task{ "s" if count != 1 else ""}. Delete or move them first, or set the project to Cancelled instead.')
        error.status_code, error.default_code = 409, "PROJECT_HAS_TASKS"
        raise error
    with transaction.atomic():
        _log(actor, "DELETE_PROJECT", row, f'Deleted project "{row.name}"')
        row.delete()
    return {"id": project_id}
