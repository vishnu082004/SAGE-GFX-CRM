"""Task list/detail and workflow actions based on task.service.js."""
from datetime import timedelta

from django.db import transaction
from django.db.models import Count, Q
from django.utils import timezone
from rest_framework.exceptions import APIException, NotFound, PermissionDenied, ValidationError

from apps.common.models import ActivityLog, Client, Department, Project, Task, TaskComment, TaskHistory, User
from apps.projects.services import OPEN_STATUSES as PROJECT_OPEN_STATUSES

EMPLOYEE_STATUSES = ("to_do", "in_progress", "waiting", "pending_approval", "completed")
CLOSED = ("completed", "cancelled")


def _admin(actor):
    return actor.role.get("name", "").lower() == "admin"


def _manager(actor):
    return actor.role.get("name", "").lower() == "department_manager"


def _manager_owns(task, actor):
    department_id = (actor.profile.get("department") or {}).get("id")
    return bool(_manager(actor) and department_id and task.department_id == department_id)


def _can_manage(task, actor):
    return _admin(actor) or _manager_owns(task, actor)


def _scope(actor):
    if _admin(actor):
        return Q()
    profile = actor.profile
    role = (profile.get("role") or {}).get("name")
    department_id = (profile.get("department") or {}).get("id")
    if role == "department_manager":
        return Q(department_id=department_id) if department_id else Q(pk=-1)
    return Q(assignee_id=actor.id) | Q(created_by_id=actor.id) | Q(project__members__user_id=actor.id)


def _visible(actor):
    return Task.objects.filter(_scope(actor)).distinct()


def _iso(value):
    return value.isoformat() if value else None


def serialize_task(task, *, compact=False, comment_count=None):
    result = {
        "id": task.id, "taskCode": task.task_code, "title": task.title,
        "startDate": _iso(task.start_date), "dueDate": _iso(task.due_date),
        "dueTime": task.due_time.strftime("%H:%M") if task.due_time else None,
        "priority": task.priority, "status": task.status,
        "createdAt": _iso(task.created_at), "updatedAt": _iso(task.updated_at),
        "completedAt": _iso(task.completed_at), "parentTaskId": task.parent_task_id,
        "client": {"id": task.client_id, "name": task.client.name} if task.client_id else None,
        "project": {"id": task.project_id, "name": task.project.name, "projectCode": task.project.project_code} if task.project_id else None,
        "department": {"id": task.department_id, "name": task.department.name} if task.department_id else None,
        "assignee": {"id": task.assignee_id, "name": task.assignee.name, "designation": task.assignee.designation} if task.assignee_id else None,
        "createdBy": {"id": task.created_by_id, "name": task.created_by.name} if task.created_by_id else None,
        "isOverdue": bool(task.due_date and task.due_date < timezone.localdate() and task.status not in CLOSED),
    }
    if not compact:
        result["description"], result["notes"] = task.description, task.notes
    if comment_count is not None:
        result["commentCount"] = comment_count
    return result


def _select(rows):
    return rows.select_related("client", "project", "department", "assignee", "created_by", "content")


def _get(task_id, actor):
    try:
        return _select(_visible(actor)).get(pk=task_id)
    except Task.DoesNotExist as exc:
        raise NotFound("Task not found") from exc


def list_tasks(query, actor):
    rows = _select(_visible(actor))
    if query.get("search"):
        term = query["search"]
        rows = rows.filter(Q(title__icontains=term) | Q(task_code__icontains=term) | Q(description__icontains=term))
    for key in ("status", "priority"):
        if query.get(key):
            rows = rows.filter(**{key: query[key]})
    for key in ("client_id", "project_id", "department_id"):
        if query.get(key):
            rows = rows.filter(**{key: query[key]})
    if "assigneeId" in query:
        rows = rows.filter(assignee_id__isnull=True) if query["assigneeId"] is None else rows.filter(assignee_id=query["assigneeId"])
    if query.get("mine"):
        rows = rows.filter(assignee_id=actor.id)
    if query.get("due_from"):
        rows = rows.filter(due_date__gte=query["due_from"])
    if query.get("due_to"):
        rows = rows.filter(due_date__lte=query["due_to"])
    if query.get("overdue"):
        rows = rows.filter(due_date__lt=timezone.localdate())
        if not query.get("status"):
            rows = rows.exclude(status__in=CLOSED)
    sort_map = {"title": "title", "taskCode": "task_code", "status": "status", "priority": "priority", "dueDate": "due_date", "startDate": "start_date", "createdAt": "created_at", "updatedAt": "updated_at"}
    order = sort_map.get(query.get("sort_by"), "due_date")
    if query.get("sort_dir") == "desc":
        order = f"-{order}"
    page, limit = query.get("page", 1), query.get("limit", 20)
    total = rows.count()
    rows = rows.annotate(comment_count=Count("taskcomment", distinct=True)).order_by(order, "id")[(page - 1) * limit:page * limit]
    items = [serialize_task(task, compact=True, comment_count=task.comment_count) for task in rows]
    return {"tasks": items, "pagination": {"page": page, "limit": limit, "total": total, "totalPages": max(1, (total + limit - 1) // limit), "hasPrev": page > 1, "hasNext": page * limit < total}}


def _permissions(task, actor):
    admin, manager, assignee = _admin(actor), _manager_owns(task, actor), task.assignee_id == actor.id
    can_manage = admin or manager
    return {"canEdit": can_manage, "canEditNotes": can_manage or assignee, "canChangeStatus": can_manage or (assignee and task.status != "cancelled"), "allowedStatuses": None if can_manage else list(EMPLOYEE_STATUSES) if assignee else [], "canChangePriority": can_manage, "canAssign": can_manage, "canDelete": admin, "canComment": True}


def _comments(task_id):
    return [{"id": c.id, "comment": c.comment, "createdAt": _iso(c.created_at), "user": {"id": c.user_id, "name": c.user.name} if c.user_id else None} for c in TaskComment.objects.filter(task_id=task_id).select_related("user").order_by("created_at")]


def _history(task_id):
    return [{"id": h.id, "fieldName": h.field_name, "oldValue": h.old_value, "newValue": h.new_value, "changedAt": _iso(h.changed_at), "changedBy": {"id": h.changed_by_id, "name": h.changed_by.name} if h.changed_by_id else None} for h in TaskHistory.objects.filter(task_id=task_id).select_related("changed_by").order_by("-changed_at")]


def detail(task_id, actor):
    task = _get(task_id, actor)
    result = serialize_task(task)
    result["parentTask"] = {"id": task.parent_task_id, "title": task.parent_task.title, "taskCode": task.parent_task.task_code} if task.parent_task_id else None
    result["subtasks"] = [{"id": r.id, "title": r.title, "taskCode": r.task_code, "status": r.status, "assignee": {"id": r.assignee_id, "name": r.assignee.name} if r.assignee_id else None} for r in Task.objects.filter(parent_task_id=task_id).select_related("assignee")]
    result["content"] = {"id": task.content_id, "contentTopic": task.content.content_topic, "contentType": task.content.content_type, "status": task.content.status} if task.content_id else None
    return {"task": result, "comments": _comments(task_id), "history": _history(task_id), "permissions": _permissions(task, actor)}


def comments(task_id, actor):
    _get(task_id, actor)
    return _comments(task_id)


def history(task_id, actor):
    _get(task_id, actor)
    return _history(task_id)


def _log(actor, action, task, description):
    ActivityLog.objects.create(user_id=actor.id, action=action, entity_type="task", entity_id=task.id, description=description[:255], created_at=timezone.now())


def _history_row(actor, task, field, old, new):
    def clip(value):
        if value is None:
            return None
        value = str(value)
        return value if len(value) <= 255 else value[:252] + "..."
    TaskHistory.objects.create(task_id=task.id, changed_by_id=actor.id, field_name=field, old_value=clip(old), new_value=clip(new), changed_at=timezone.now())


def add_comment(task_id, comment, actor):
    task = _get(task_id, actor)
    with transaction.atomic():
        row = TaskComment.objects.create(task_id=task_id, user_id=actor.id, comment=comment, created_at=timezone.now(), updated_at=timezone.now())
        _log(actor, "ADD_TASK_COMMENT", task, f'Commented on "{task.title}"')
    return {"id": row.id, "comment": row.comment, "createdAt": _iso(row.created_at), "user": {"id": actor.id, "name": actor.profile["name"]}}


def _save_patch(task, patch, actor, action):
    tracked = ("title", "description", "notes", "status", "priority", "start_date", "due_date", "due_time", "task_code", "assignee_id", "project_id", "client_id", "department_id")
    old_values = {field: getattr(task, field) for field in patch if field in tracked}
    changed = {field: value for field, value in patch.items() if field in tracked and old_values[field] != value}
    if not changed:
        return task
    with transaction.atomic():
        for field, value in patch.items():
            setattr(task, field, value)
        task.updated_at = timezone.now()
        task.save(update_fields=[*patch.keys(), "updated_at"])
        refreshed = _get(task.id, actor)
        for field, old in old_values.items():
            if field not in changed:
                continue
            display = {"start_date": "startDate", "due_date": "dueDate", "due_time": "dueTime", "task_code": "taskCode", "assignee_id": "assignee", "project_id": "project", "client_id": "client", "department_id": "department"}.get(field, field)
            new = getattr(refreshed, field)
            if field.endswith("_id") and old != new:
                relation = {"assignee_id": ("assignee", User), "project_id": ("project", Project), "client_id": ("client", Client), "department_id": ("department", Department)}[field]
                model = relation[1]
                old_name = model.objects.filter(pk=old).values_list("name", flat=True).first() if old else None
                new_name = model.objects.filter(pk=new).values_list("name", flat=True).first() if new else None
                old, new = old_name, new_name
            _history_row(actor, refreshed, display, old, new)
        if "status" in changed:
            _log(actor, "TASK_STATUS_CHANGE", refreshed, f'"{task.title}" status: {old_values["status"]} → {task.status}')
        if "priority" in changed:
            _log(actor, "TASK_PRIORITY_CHANGE", refreshed, f'"{task.title}" priority: {old_values["priority"]} → {task.priority}')
        if "assignee_id" in changed:
            before_id = old_values["assignee_id"]
            action_name = "TASK_UNASSIGNED" if task.assignee_id is None else "TASK_REASSIGNED" if before_id else "TASK_ASSIGNED"
            _log(actor, action_name, refreshed, f'Assignment changed for "{task.title}"')
        other = set(changed) - {"status", "priority", "assignee_id"}
        if other:
            _log(actor, action, refreshed, f'Updated task "{task.title}": {", ".join(sorted(other))}')
    return refreshed


def _check_date_order(start, due):
    if start and due and due < start:
        raise ValidationError("Due date cannot be before the start date", code="INVALID_DATE_RANGE")


def _refs(data, existing=None):
    project_id = data.get("project_id", existing.project_id if existing else None)
    client_id = data.get("client_id", existing.client_id if existing else None)
    if project_id:
        project = Project.objects.filter(pk=project_id).values("id", "client_id").first()
        if not project:
            raise ValidationError("Selected project does not exist", code="INVALID_PROJECT")
        if client_id and client_id != project["client_id"]:
            raise ValidationError("The selected project belongs to a different client", code="CLIENT_PROJECT_MISMATCH")
        return project_id, project["client_id"]
    if client_id and not Client.objects.filter(pk=client_id).exists():
        raise ValidationError("Selected client does not exist", code="INVALID_CLIENT")
    return None, client_id


def _assignable(user_id):
    try:
        row = User.objects.get(pk=user_id)
    except User.DoesNotExist as exc:
        raise ValidationError("Selected assignee does not exist", code="INVALID_ASSIGNEE") from exc
    if row.status != "active":
        raise ValidationError(f"{row.name} is inactive and cannot be assigned tasks", code="INACTIVE_ASSIGNEE")
    return row


def create_task(data, actor):
    project_id, client_id = _refs(data)
    if data.get("department_id") and not Department.objects.filter(pk=data["department_id"]).exists():
        raise ValidationError("Selected department does not exist", code="INVALID_DEPARTMENT")
    if _manager(actor):
        own_department_id = (actor.profile.get("department") or {}).get("id")
        if not own_department_id or data.get("department_id") != own_department_id:
            raise PermissionDenied("Department managers can create tasks only in their own department", code="DEPARTMENT_SCOPE")
    if data.get("assignee_id"):
        assigned = _assignable(data["assignee_id"])
        if _manager(actor) and assigned.department_id != (actor.profile.get("department") or {}).get("id"):
            raise PermissionDenied("Department managers can assign tasks only to their own team", code="DEPARTMENT_SCOPE")
    _check_date_order(data.get("start_date"), data.get("due_date"))
    code = data.get("task_code")
    if not code:
        maximum = 0
        for value in Task.objects.filter(task_code__startswith="TSK").values_list("task_code", flat=True):
            suffix = (value or "")[3:]
            if suffix.isdigit():
                maximum = max(maximum, int(suffix))
        code = f"TSK{maximum + 1:04d}"
    if Task.objects.filter(task_code=code).exists():
        raise ValidationError(f'Task code "{code}" is already taken', code="DUPLICATE_FIELD")
    now, status_value = timezone.now(), data.get("status", "to_do")
    allowed = ("title", "description", "notes", "start_date", "due_date", "due_time", "priority", "department_id", "assignee_id")
    fields = {key: value for key, value in data.items() if key in allowed}
    with transaction.atomic():
        task = Task.objects.create(**fields, task_code=code, client_id=client_id, project_id=project_id, created_by_id=actor.id, status=status_value, priority=data.get("priority", "medium"), completed_at=now if status_value == "completed" else None, created_at=now, updated_at=now)
        _history_row(actor, task, "created", None, f"Task created{f' and assigned to {task.assignee.name}' if task.assignee_id else ''}")
        _log(actor, "CREATE_TASK", task, f'Created task "{task.title}"')
    return _get(task.id, actor)


def update_task(task_id, data, actor):
    task = _get(task_id, actor)
    admin, manager = _admin(actor), _manager_owns(task, actor)
    if not admin and not manager:
        disallowed = list(data)
        if disallowed != ["notes"] and set(disallowed) != {"notes"}:
            raise PermissionDenied(f"Employees can only update notes on their tasks (not: {', '.join(disallowed)})", code="FIELD_NOT_PERMITTED")
        if task.assignee_id != actor.id:
            raise PermissionDenied("You can only change tasks assigned to you", code="NOT_ASSIGNEE")
    patch = dict(data)
    project_id, client_id = _refs(patch, task) if "project_id" in patch or "client_id" in patch else (task.project_id, task.client_id)
    if "project_id" in patch or "client_id" in patch:
        patch["project_id"], patch["client_id"] = project_id, client_id
    if patch.get("assignee_id") and patch["assignee_id"] != task.assignee_id:
        assigned = _assignable(patch["assignee_id"])
        if _manager(actor) and assigned.department_id != patch.get("department_id", task.department_id):
            raise PermissionDenied("Department managers can assign tasks only to employees in their department", code="DEPARTMENT_SCOPE")
    if patch.get("department_id") and not Department.objects.filter(pk=patch["department_id"]).exists():
        raise ValidationError("Selected department does not exist", code="INVALID_DEPARTMENT")
    if _manager(actor) and patch.get("department_id", task.department_id) != (actor.profile.get("department") or {}).get("id"):
        raise PermissionDenied("Department managers cannot move tasks outside their department", code="DEPARTMENT_SCOPE")
    _check_date_order(patch.get("start_date", task.start_date), patch.get("due_date", task.due_date))
    if patch.get("status") and patch["status"] != task.status:
        patch["completed_at"] = timezone.now() if patch["status"] == "completed" else None
    return _save_patch(task, patch, actor, "UPDATE_TASK")


def change_status(task_id, status, actor):
    task = _get(task_id, actor)
    if not _can_manage(task, actor):
        if task.assignee_id != actor.id:
            raise PermissionDenied("You can only change tasks assigned to you", code="NOT_ASSIGNEE")
        if task.status == "cancelled":
            raise PermissionDenied("This task was cancelled; only an admin can reopen it", code="TASK_CANCELLED")
        if status not in EMPLOYEE_STATUSES:
            raise PermissionDenied(f'Employees cannot set a task to "{status}". Allowed: {", ".join(EMPLOYEE_STATUSES)}', code="STATUS_NOT_PERMITTED")
    if status == task.status:
        return task
    return _save_patch(task, {"status": status, "completed_at": timezone.now() if status == "completed" else None}, actor, "TASK_STATUS_CHANGE")


def change_priority(task_id, priority, actor):
    task = _get(task_id, actor)
    if not _can_manage(task, actor):
        raise PermissionDenied("Only Admin or the task's department manager can change priority", code="NOT_PERMITTED")
    if priority == task.priority:
        return task
    return _save_patch(task, {"priority": priority}, actor, "TASK_PRIORITY_CHANGE")


def assign_task(task_id, assignee_id, actor):
    task = _get(task_id, actor)
    if not _can_manage(task, actor):
        raise PermissionDenied("Only Admin or the task's department manager can assign tasks", code="NOT_PERMITTED")
    if task.assignee_id == assignee_id:
        return task
    if assignee_id is not None:
        assigned = _assignable(assignee_id)
        if _manager(actor) and assigned.department_id != task.department_id:
            raise PermissionDenied("Department managers can assign tasks only to employees in their department", code="DEPARTMENT_SCOPE")
    return _save_patch(task, {"assignee_id": assignee_id}, actor, "TASK_ASSIGNED")


def delete_task(task_id, actor):
    task = _get(task_id, actor)
    with transaction.atomic():
        Task.objects.filter(parent_task_id=task_id).update(parent_task_id=None)
        task.delete()
        _log(actor, "DELETE_TASK", task, f'Deleted task "{task.title}"')
    return {"id": task_id}
