"""Client query and write rules ported from the legacy client service."""
from django.db import transaction
from django.db.models import Count, Q
from django.utils import timezone
from rest_framework.exceptions import APIException, NotFound, ValidationError

from apps.common.models import ActivityLog, Client, Project, Task


def _is_admin(user):
    return user.role.get("name", "").lower() == "admin"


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
    return Q(project__projectmember__user_id=user.id) | Q(task__assignee_id=user.id)


def visible_clients(user):
    return Client.objects.filter(client_scope(user)).distinct()


def serialize_client(client, *, project_count=None, task_count=None):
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
    }
    if project_count is not None:
        result["projectCount"] = project_count
    if task_count is not None:
        result["taskCount"] = task_count
    return result


def log_activity(actor, action, client, description):
    ActivityLog.objects.create(
        user_id=actor.id,
        action=action,
        entity_type="client",
        entity_id=client.id,
        description=description[:255],
        created_at=timezone.now(),
    )


def list_clients(query, actor):
    rows = visible_clients(actor)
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
    now = timezone.now()
    with transaction.atomic():
        client = Client.objects.create(**fields, client_code=code, status=fields.get("status", "active"), created_at=now, updated_at=now)
        log_activity(actor, "CREATE_CLIENT", client, f'Created client "{client.name}"')
    return client


def update_client(client_id, data, actor):
    client = get_client(client_id, actor)
    values = dict(data)
    code = values.get("client_code", client.client_code)
    if code and code != client.client_code and Client.objects.filter(client_code=code).exclude(pk=client_id).exists():
        raise ValidationError({"clientCode": [f'Client code "{code}" is already taken']}, code="DUPLICATE_FIELD")
    if not values:
        return client
    old_status = client.status
    status_changed = values.get("status", old_status) != old_status
    with transaction.atomic():
        for key, value in values.items():
            setattr(client, key, value)
        client.updated_at = timezone.now()
        client.save(update_fields=[*values.keys(), "updated_at"])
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
        client.delete()
        log_activity(actor, "DELETE_CLIENT", client, f'Deleted client "{client.name}"')
    return {"id": client_id}
