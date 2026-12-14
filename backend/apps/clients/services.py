"""Client query and write rules ported from the legacy client service."""
from django.db import transaction
from django.db.models import Count, Q
from django.utils import timezone
from rest_framework.exceptions import APIException, NotFound, ValidationError

from apps.common.models import ActivityLog, Client, ClientEditorAssignment, ClientService, Project, Task, User

VIDEO_EDITOR_DEPARTMENTS = ("video editing", "video & reel editing")


def _is_admin(user):
    return user.role.get("name", "").lower() == "admin"


def is_video_editor(user):
    profile = getattr(user, "profile", {})
    department = ((profile.get("department") or {}).get("name") or "").strip().lower()
    return user.role.get("name", "").lower() == "employee" and department in VIDEO_EDITOR_DEPARTMENTS


def client_scope(user):
    if _is_admin(user):
        return Q()
    profile = getattr(user, "profile", {})
    role = (profile.get("role") or {}).get("name", "")
    department_id = (profile.get("department") or {}).get("id")
    if role == "department_manager":
        if not department_id:
            return Q(pk=-1)
        return Q(project__department_id=department_id) | Q(task__department_id=department_id)
    scope = Q(project__members__user_id=user.id) | Q(task__assignee_id=user.id)
    if is_video_editor(user):
        scope |= Q(editor_assignments__user_id=user.id) | Q(content__designer_id=user.id)
    return scope


def visible_clients(user):
    return Client.objects.filter(client_scope(user)).distinct()


def serialize_client(client, *, project_count=None, task_count=None, include_editor_ids=False):
    client_services = ClientService.objects.filter(client_id=client.id).select_related("service").order_by("service__name")
    result = {
        "id": client.id,
        "clientCode": client.client_code,
        "name": client.name,
        "contactPerson": client.contact_person,
        "phone": client.phone,
        "email": client.email,
        "address": client.address,
        "status": client.status,
        "startDate": client.start_date.isoformat() if client.start_date else None,
        "notes": client.notes,
        "createdAt": client.created_at.isoformat() if client.created_at else None,
        "updatedAt": client.updated_at.isoformat() if client.updated_at else None,
        "services": [{"id": row.service_id, "name": row.service.name} for row in client_services],
    }
    if project_count is not None:
        result["projectCount"] = project_count
    if task_count is not None:
        result["taskCount"] = task_count
    if include_editor_ids:
        result["editorIds"] = list(
            ClientEditorAssignment.objects.filter(client_id=client.id)
            .order_by("user__name", "user_id")
            .values_list("user_id", flat=True)
        )
    return result


def video_editor_options():
    rows = User.objects.filter(
        role__name="employee",
        department__name__in=("Video Editing", "Video & Reel Editing"),
    ).select_related("department").order_by("name", "id")
    return [
        {
            "id": row.id,
            "name": row.name,
            "department": row.department.name,
            "status": row.status,
        }
        for row in rows
    ]


def log_activity(actor, action, client, description):
    ActivityLog.objects.create(
        user_id=actor.id,
        action=action,
        entity_type="client",
        entity_id=client.id,
        description=description[:255],
        created_at=timezone.now(),
    )


def list_clients(query, actor, *, assigned_only=False):
    rows = visible_clients(actor)
    if assigned_only:
        rows = rows.filter(editor_assignments__user_id=actor.id)
    search = query.get("search")
    if search:
        rows = rows.filter(
            Q(name__icontains=search)
            | Q(client_code__icontains=search)
            | Q(contact_person__icontains=search)
            | Q(email__icontains=search)
            | Q(phone__icontains=search)
        )
    if query.get("status"):
        rows = rows.filter(status=query["status"])

    sort_map = {
        "name": "name", "clientCode": "client_code", "status": "status",
        "startDate": "start_date", "createdAt": "created_at",
    }
    order = sort_map.get(query.get("sort_by"), "name")
    if query.get("sort_dir") == "desc":
        order = f"-{order}"
    total = rows.count()
    page = query.get("page", 1)
    limit = query.get("limit", 20)
    rows = rows.annotate(project_count=Count("project", distinct=True), task_count=Count("task", distinct=True))
    result = rows.order_by(order, "id")[(page - 1) * limit: page * limit]
    clients = [serialize_client(c, project_count=c.project_count, task_count=c.task_count) for c in result]
    return {
        "clients": clients,
        "pagination": {
            "page": page, "limit": limit, "total": total,
            "totalPages": max(1, (total + limit - 1) // limit),
            "hasPrev": page > 1, "hasNext": page * limit < total,
        },
    }


def get_client(client_id, actor):
    try:
        return visible_clients(actor).get(pk=client_id)
    except Client.DoesNotExist as exc:
        raise NotFound("Client not found") from exc


def create_client(data, actor):
    fields = dict(data)
    service_ids = fields.pop("service_ids", [])
    editor_ids = fields.pop("editor_ids", [])
    code = fields.pop("client_code", None)
    if code and Client.objects.filter(client_code=code).exists():
        raise ValidationError({"clientCode": [f'Client code "{code}" is already taken']}, code="DUPLICATE_FIELD")
    if not code:
        sequence = 1
        for existing in Client.objects.filter(client_code__startswith="CL").values_list("client_code", flat=True):
            suffix = existing[2:] if existing else ""
            if suffix.isdigit():
                sequence = max(sequence, int(suffix) + 1)
        code = f"CL{sequence:03d}"
    if Client.objects.filter(client_code=code).exists():
        raise ValidationError({"clientCode": [f'Client code "{code}" is already taken']}, code="DUPLICATE_FIELD")
    status_val = fields.pop("status", "active") or "active"
    now = timezone.now()
    with transaction.atomic():
        client = Client.objects.create(**fields, client_code=code, status=status_val, created_at=now, updated_at=now)
        ClientService.objects.bulk_create([ClientService(client_id=client.id, service_id=service.id, created_at=now, updated_at=now) for service in service_ids])
        ClientEditorAssignment.objects.bulk_create([
            ClientEditorAssignment(client_id=client.id, user_id=user.id, assigned_at=now)
            for user in {editor.id: editor for editor in editor_ids}.values()
        ])
        log_activity(actor, "CREATE_CLIENT", client, f'Created client "{client.name}"')
    return client


def update_client(client_id, data, actor):
    client = get_client(client_id, actor)
    values = dict(data)
    service_ids = values.pop("service_ids", None)
    editor_ids = values.pop("editor_ids", None)
    code = values.get("client_code", client.client_code)
    if code and code != client.client_code and Client.objects.filter(client_code=code).exclude(pk=client_id).exists():
        raise ValidationError({"clientCode": [f'Client code "{code}" is already taken']}, code="DUPLICATE_FIELD")
    if not values and service_ids is None and editor_ids is None:
        return client
    old_status = client.status
    status_changed = values.get("status", old_status) != old_status
    with transaction.atomic():
        now = timezone.now()
        if values:
            for key, value in values.items():
                setattr(client, key, value)
            client.updated_at = now
            client.save(update_fields=[*values.keys(), "updated_at"])
        if service_ids is not None:
            selected_ids = {service.id for service in service_ids}
            existing_ids = set(ClientService.objects.filter(client_id=client.id).values_list("service_id", flat=True))
            ClientService.objects.filter(client_id=client.id).exclude(service_id__in=selected_ids).delete()
            ClientService.objects.bulk_create([ClientService(client_id=client.id, service_id=service_id, created_at=now, updated_at=now) for service_id in selected_ids - existing_ids])
        if editor_ids is not None:
            selected_ids = {editor.id for editor in editor_ids}
            existing_ids = set(ClientEditorAssignment.objects.filter(client_id=client.id).values_list("user_id", flat=True))
            ClientEditorAssignment.objects.filter(client_id=client.id).exclude(user_id__in=selected_ids).delete()
            ClientEditorAssignment.objects.bulk_create([
                ClientEditorAssignment(client_id=client.id, user_id=user_id, assigned_at=now)
                for user_id in selected_ids - existing_ids
            ])
        if values or service_ids is not None or editor_ids is not None:
            action = "CLIENT_STATUS_CHANGE" if status_changed else "UPDATE_CLIENT"
            desc = (f'Status of "{client.name}" changed from {old_status} to {client.status}'
                    if status_changed else f'Updated client "{client.name}"')
            log_activity(actor, action, client, desc)
    return client


def delete_client(client_id, actor):
    client = get_client(client_id, actor)
    project_count = Project.objects.filter(client_id=client_id).count()
    task_count = Task.objects.filter(client_id=client_id).count()
    if project_count or task_count:
        parts = []
        if project_count:
            parts.append(f"{project_count} project{'s' if project_count != 1 else ''}")
        if task_count:
            parts.append(f"{task_count} task{'s' if task_count != 1 else ''}")
        error = APIException(
            f'Cannot delete "{client.name}": it still has {" and ".join(parts)}. Delete or move those first, or set the client to Inactive instead.'
        )
        error.status_code = 409
        error.default_code = "CLIENT_HAS_WORK"
        raise error
    with transaction.atomic():
        log_activity(actor, "DELETE_CLIENT", client, f'Deleted client "{client.name}"')
        client.delete()
    return {"id": client_id}
