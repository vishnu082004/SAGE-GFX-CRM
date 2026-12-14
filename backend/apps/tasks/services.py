"""Task list/detail and workflow actions based on task.service.js."""
from datetime import timedelta

from django.db import transaction
from django.db.models import Count, Q
from django.utils import timezone
from rest_framework.exceptions import APIException, NotFound, PermissionDenied, ValidationError

from apps.common.models import ActivityLog, Client, Content, ContentHistory, Department, Notification, Project, Task, TaskComment, TaskHistory, User
from apps.projects.services import OPEN_STATUSES as PROJECT_OPEN_STATUSES

EMPLOYEE_STATUSES = ("to_do", "in_progress", "waiting", "pending_approval", "completed")
SMM_REVIEW_STATUSES = ("to_do", "in_progress", "pending_approval", "revision_required", "completed")
SMM_CREATIVE_DEPTS = ("smm", "video editing", "video & reel editing", "videography")
CLOSED = ("completed", "cancelled")


def _admin(actor):
    return actor.role.get("name", "").lower() == "admin"


def _manager(actor):
    return actor.role.get("name", "").lower() == "department_manager"


def _employee(actor):
    return actor.role.get("name", "").lower() == "employee"


def _manager_owns(task, actor):
    department_id = (actor.profile.get("department") or {}).get("id")
    return bool(_manager(actor) and department_id and task.department_id == department_id)


def _smm_user(actor):
    return ((actor.profile.get("department") or {}).get("name") or "").strip().lower() == "smm"


def _is_smm_creative_dept(department_name):
    return (department_name or "").strip().lower() in SMM_CREATIVE_DEPTS


def _can_manage(task, actor):
    return (
        _admin(actor)
        or _manager_owns(task, actor)
        or (
            _smm_user(actor)
            and (
                task.created_by_id == actor.id
                or bool(task.department_id and _is_smm_creative_dept(task.department.name))
            )
        )
    )


def _scope(actor):
    if _admin(actor):
        return Q()
    profile = actor.profile
    role = (profile.get("role") or {}).get("name")
    dept_info = profile.get("department") or {}
    department_id = dept_info.get("id")
    dept_name = (dept_info.get("name") or "").strip().lower()
    if dept_name == "smm":
        return (
            Q(department__name__in=("SMM", "Video Editing", "Videography"))
            | Q(assignee_id=actor.id)
            | Q(created_by_id=actor.id)
            | Q(project__members__user_id=actor.id)
        )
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
        "content": {
            "id": task.content.sheet_row_id,
            "contentTopic": task.content.content_topic,
            "contentType": task.content.content_type,
            "status": task.content.status,
        } if task.content_id else None,
        "isOverdue": bool(task.due_date and task.due_date < timezone.localdate() and task.status not in CLOSED),
    }
    if not compact:
        result["description"], result["notes"] = task.description, task.notes
    else:
        result["notes"] = task.notes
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
    admin, assignee = _admin(actor), task.assignee_id == actor.id
    can_manage = _can_manage(task, actor)
    employee_can_update = _employee(actor) and assignee and task.status != "cancelled"
    smm_can_review = (
        _employee(actor)
        and _smm_user(actor)
        and not assignee
        and task.status != "cancelled"
        and bool(task.department_id and _is_smm_creative_dept(task.department.name))
    )
    allowed_statuses = (
        list(EMPLOYEE_STATUSES)
        if employee_can_update
        else list(SMM_REVIEW_STATUSES)
        if smm_can_review
        else []
    )
    return {
        "canEdit": can_manage,
        "canEditNotes": can_manage or assignee,
        "canChangeStatus": employee_can_update or smm_can_review,
        "canReview": smm_can_review,
        "allowedStatuses": allowed_statuses,
        "canChangePriority": can_manage,
        "canAssign": can_manage,
        "canDelete": admin,
        "canComment": True,
    }


def _comments(task_id):
    return [{"id": c.id, "comment": c.comment, "createdAt": _iso(c.created_at), "user": {"id": c.user_id, "name": c.user.name} if c.user_id else None} for c in TaskComment.objects.filter(task_id=task_id).select_related("user").order_by("created_at")]


def _history(task_id):
    return [{"id": h.id, "fieldName": h.field_name, "oldValue": h.old_value, "newValue": h.new_value, "changedAt": _iso(h.changed_at), "changedBy": {"id": h.changed_by_id, "name": h.changed_by.name} if h.changed_by_id else None} for h in TaskHistory.objects.filter(task_id=task_id).select_related("changed_by").order_by("-changed_at")]


def detail(task_id, actor):
    task = _get(task_id, actor)
    result = serialize_task(task)
    result["parentTask"] = {"id": task.parent_task_id, "title": task.parent_task.title, "taskCode": task.parent_task.task_code} if task.parent_task_id else None
    result["subtasks"] = [{"id": r.id, "title": r.title, "taskCode": r.task_code, "status": r.status, "assignee": {"id": r.assignee_id, "name": r.assignee.name} if r.assignee_id else None} for r in Task.objects.filter(parent_task_id=task_id).select_related("assignee")]
    result["content"] = {"id": task.content.sheet_row_id, "contentTopic": task.content.content_topic, "contentType": task.content.content_type, "status": task.content.status} if task.content_id else None
    return {"task": result, "comments": _comments(task_id), "history": _history(task_id), "permissions": _permissions(task, actor)}


def comments(task_id, actor):
    _get(task_id, actor)
    return _comments(task_id)


def history(task_id, actor):
    _get(task_id, actor)
    return _history(task_id)


def _log(actor, action, task, description):
    ActivityLog.objects.create(user_id=actor.id, action=action, entity_type="task", entity_id=task.id, description=description[:255], created_at=timezone.now())


def _notify(user_id, *, title, message, kind, task=None, now=None):
    if not user_id:
        return
    Notification.objects.create(
        user_id=user_id,
        title=title[:150],
        message=message[:1000] if message else None,
        type=kind,
        related_task_id=task.id if task else None,
        related_content_id=task.content_id if task else None,
        is_read=False,
        created_at=now or timezone.now(),
    )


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
    department_obj = None
    if data.get("department_id"):
        department_obj = Department.objects.filter(pk=data["department_id"]).first()
        if not department_obj:
            raise ValidationError("Selected department does not exist", code="INVALID_DEPARTMENT")
    allowed_smm_depts = {"smm", "video editing", "videography"}
    is_smm_creator = _employee(actor) and _smm_user(actor)
    if _manager(actor):
        own_department_id = (actor.profile.get("department") or {}).get("id")
        if not own_department_id or data.get("department_id") != own_department_id:
            raise PermissionDenied("Department managers can create tasks only in their own department", code="DEPARTMENT_SCOPE")
    elif is_smm_creator:
        if not department_obj or department_obj.name.strip().lower() not in allowed_smm_depts:
            raise PermissionDenied("SMM team members can create tasks only in SMM, Video Editing, or Videography", code="DEPARTMENT_SCOPE")
    if data.get("assignee_id"):
        assigned = _assignable(data["assignee_id"])
        if _manager(actor) and assigned.department_id != (actor.profile.get("department") or {}).get("id"):
            raise PermissionDenied("Department managers can assign tasks only to their own team", code="DEPARTMENT_SCOPE")
        if is_smm_creator:
            assigned_dept = Department.objects.filter(pk=assigned.department_id).values_list("name", flat=True).first() or ""
            if assigned_dept.strip().lower() not in allowed_smm_depts:
                raise PermissionDenied("SMM team members can assign tasks only to SMM or Editing staff", code="DEPARTMENT_SCOPE")
    _check_date_order(data.get("start_date"), data.get("due_date"))
    resolved_content_id = None
    if data.get("content_id"):
        content_row = Content.objects.filter(sheet_row_id=data["content_id"]).values("id", "client_id").first()
        if not content_row:
            raise ValidationError("Selected content item does not exist", code="INVALID_CONTENT")
        resolved_content_id = content_row["id"]
        if client_id is None and content_row["client_id"]:
            client_id = content_row["client_id"]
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
    if status_value not in ("to_do", "waiting"):
        raise PermissionDenied("New tasks start in To Do or Draft (Waiting); assigned employees update status during execution", code="STATUS_READ_ONLY")
    allowed = ("title", "description", "notes", "start_date", "due_date", "due_time", "department_id", "assignee_id")
    fields = {key: value for key, value in data.items() if key in allowed}
    with transaction.atomic():
        task = Task.objects.create(**fields, task_code=code, client_id=client_id, project_id=project_id, content_id=resolved_content_id, created_by_id=actor.id, status=status_value, priority=data.get("priority", "medium"), completed_at=now if status_value == "completed" else None, created_at=now, updated_at=now)
        _history_row(actor, task, "created", None, f"Task created{f' and assigned to {task.assignee.name}' if task.assignee_id else ''}")
        _log(actor, "CREATE_TASK", task, f'Created task "{task.title}"')
        if task.assignee_id and task.assignee_id != actor.id:
            sender = actor.profile.get("name") or "SMM"
            client_note = f" for {task.client.name}" if task.client_id else ""
            _notify(
                task.assignee_id,
                title=f"New task assigned: {task.title}",
                message=f'{sender} assigned "{task.title}"{client_note}.',
                kind="task_assigned",
                task=task,
                now=now,
            )
    return _get(task.id, actor)


def update_task(task_id, data, actor):
    task = _get(task_id, actor)
    if "status" in data and data["status"] != task.status:
        raise PermissionDenied("Task status can only be changed by the assigned employee", code="STATUS_READ_ONLY")
    if not _can_manage(task, actor):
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
        if _employee(actor) and _smm_user(actor):
            assigned_dept = Department.objects.filter(pk=assigned.department_id).values_list("name", flat=True).first() or ""
            if not _is_smm_creative_dept(assigned_dept):
                raise PermissionDenied("SMM team members can assign tasks only to SMM or Editing staff", code="DEPARTMENT_SCOPE")
    if patch.get("department_id"):
        target_dept = Department.objects.filter(pk=patch["department_id"]).first()
        if not target_dept:
            raise ValidationError("Selected department does not exist", code="INVALID_DEPARTMENT")
        if _employee(actor) and _smm_user(actor) and not _is_smm_creative_dept(target_dept.name):
            raise PermissionDenied("SMM team members cannot move tasks outside SMM or Editing departments", code="DEPARTMENT_SCOPE")
    if _manager(actor) and patch.get("department_id", task.department_id) != (actor.profile.get("department") or {}).get("id"):
        raise PermissionDenied("Department managers cannot move tasks outside their department", code="DEPARTMENT_SCOPE")
    _check_date_order(patch.get("start_date", task.start_date), patch.get("due_date", task.due_date))
    return _save_patch(task, patch, actor, "UPDATE_TASK")


def change_status(task_id, status, actor):
    task = _get(task_id, actor)
    if not _employee(actor):
        raise PermissionDenied("Only employees can update task status", code="STATUS_READ_ONLY")
    is_assignee = task.assignee_id == actor.id
    is_smm_reviewer = (
        not is_assignee
        and _smm_user(actor)
        and bool(task.department_id and _is_smm_creative_dept(task.department.name))
    )
    if not is_assignee and not is_smm_reviewer:
        raise PermissionDenied("You can only change tasks assigned to you", code="NOT_ASSIGNEE")
    if task.status == "cancelled":
        raise PermissionDenied("This task was cancelled; contact an administrator", code="TASK_CANCELLED")
    allowed = EMPLOYEE_STATUSES if is_assignee else SMM_REVIEW_STATUSES
    if status not in allowed:
        raise PermissionDenied(f'Employees cannot set a task to "{status}". Allowed: {", ".join(allowed)}', code="STATUS_NOT_PERMITTED")
    if status == task.status:
        return task
    now = timezone.now()
    updated = _save_patch(task, {"status": status, "completed_at": now if status == "completed" else None}, actor, "TASK_STATUS_CHANGE")
    # Keep linked Content deliverable in sync during SMM <-> Video Editing execution
    if updated.content_id:
        content_row = updated.content
        next_content_status = None
        if status == "in_progress" and content_row.status == "planning":
            next_content_status = "in_production"
        elif is_assignee and status == "pending_approval" and content_row.status in ("planning", "in_production", "revision_requested"):
            next_content_status = "smm_review"
        elif is_smm_reviewer and status == "revision_required" and content_row.status not in ("published", "cancelled"):
            next_content_status = "revision_requested"
        elif is_smm_reviewer and status == "completed" and content_row.status in ("smm_review", "in_production", "revision_requested"):
            next_content_status = "completed"
        if next_content_status and content_row.status != next_content_status:
            old_content_status = content_row.status
            content_row.status = next_content_status
            content_row.updated_by_id = actor.id
            content_row.updated_at = now
            content_row.save(update_fields=["status", "updated_by_id", "updated_at"])
            ContentHistory.objects.create(
                content_id=content_row.id,
                changed_by_id=actor.id,
                field_name="status",
                old_value=old_content_status,
                new_value=next_content_status,
                changed_at=now,
            )
    if is_assignee and status in ("pending_approval", "completed"):
        recipient_ids = set(User.objects.filter(status="active", department__name__iexact="SMM").values_list("id", flat=True))
        if updated.created_by_id:
            recipient_ids.add(updated.created_by_id)
        recipient_ids.discard(actor.id)
        label = "ready for SMM review" if status == "pending_approval" else "completed"
        for uid in recipient_ids:
            _notify(
                uid,
                title=f"Editor task {label}: {updated.title}",
                message=f'{actor.profile.get("name") or "Editor"} marked "{updated.title}" as {status.replace("_", " ")}.',
                kind="approval_update",
                task=updated,
                now=now,
            )
    elif is_smm_reviewer and updated.assignee_id and updated.assignee_id != actor.id and status in ("revision_required", "completed"):
        title = f"Revision requested: {updated.title}" if status == "revision_required" else f"Task approved: {updated.title}"
        kind = "revision_request" if status == "revision_required" else "task_completed"
        _notify(
            updated.assignee_id,
            title=title,
            message=f'{actor.profile.get("name") or "SMM"} updated "{updated.title}" to {status.replace("_", " ")}.',
            kind=kind,
            task=updated,
            now=now,
        )
    return updated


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
        if _employee(actor) and _smm_user(actor):
            assigned_dept = Department.objects.filter(pk=assigned.department_id).values_list("name", flat=True).first() or ""
            if not _is_smm_creative_dept(assigned_dept):
                raise PermissionDenied("SMM team members can assign tasks only to SMM or Editing staff", code="DEPARTMENT_SCOPE")
    updated = _save_patch(task, {"assignee_id": assignee_id}, actor, "TASK_ASSIGNED")
    if assignee_id and assignee_id != actor.id:
        _notify(
            assignee_id,
            title=f"Task assigned to you: {updated.title}",
            message=f'{actor.profile.get("name") or "Team Lead"} assigned "{updated.title}" to you.',
            kind="task_assigned",
            task=updated,
        )
    return updated


def delete_task(task_id, actor):
    task = _get(task_id, actor)
    with transaction.atomic():
        Task.objects.filter(parent_task_id=task_id).update(parent_task_id=None)
        _log(actor, "DELETE_TASK", task, f'Deleted task "{task.title}"')
        task.delete()
    return {"id": task_id}
