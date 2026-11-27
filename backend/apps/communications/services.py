from datetime import datetime, time, timezone as dt_timezone

from django.db.models import Q
from django.utils import timezone
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError

from apps.common.models import ActivityLog, Client, Communication, Content, Project


def _admin(actor):
    return actor.role.get("name", "").lower() == "admin"


def _visible(actor):
    if _admin(actor):
        return Communication.objects.all()
    profile = actor.profile
    role = (profile.get("role") or {}).get("name")
    department_id = (profile.get("department") or {}).get("id")
    if role == "department_manager":
        scope = Q(client__project__department_id=department_id) | Q(client__task__department_id=department_id) if department_id else Q(pk=-1)
    else:
        scope = Q(client__project__projectmember__user_id=actor.id) | Q(client__task__assignee_id=actor.id)
    return Communication.objects.filter(scope).distinct()


def _client_scope(actor):
    if _admin(actor):
        return Q()
    profile = actor.profile
    role = (profile.get("role") or {}).get("name")
    department_id = (profile.get("department") or {}).get("id")
    if role == "department_manager":
        return Q(project__department_id=department_id) | Q(task__department_id=department_id) if department_id else Q(pk=-1)
    return Q(project__projectmember__user_id=actor.id) | Q(task__assignee_id=actor.id)


def _project_scope(actor):
    if _admin(actor):
        return Q()
    profile = actor.profile
    if (profile.get("role") or {}).get("name") == "department_manager":
        department_id = (profile.get("department") or {}).get("id")
        return Q(department_id=department_id) if department_id else Q(pk=-1)
    return Q(members__user_id=actor.id) | Q(task__assignee_id=actor.id)


def _date(value):
    return value.isoformat() if value else None


def _shape(row, actor):
    today = timezone.localdate()
    return {
        "id": row.id, "commType": row.comm_type, "message": row.message,
        "commDate": _date(row.comm_date), "commTime": row.comm_time.strftime("%H:%M") if row.comm_time else None,
        "followUpDate": _date(row.follow_up_date), "notes": row.notes,
        "createdAt": row.created_at.isoformat() if row.created_at else None,
        "updatedAt": row.updated_at.isoformat() if row.updated_at else None,
        "client": {"id": row.client_id, "name": row.client.name, "clientCode": row.client.client_code},
        "project": {"id": row.project_id, "name": row.project.name, "projectCode": row.project.project_code} if row.project_id else None,
        "content": {"id": row.content.sheet_row_id, "topic": row.content.content_topic, "platform": row.content.platform, "contentDate": _date(row.content.content_date)} if row.content_id else None,
        "addedBy": {"id": row.added_by_id, "name": row.added_by.name} if row.added_by_id else None,
        "followUpDue": bool(row.follow_up_date and row.follow_up_date <= today),
        "canEdit": _admin(actor) or row.added_by_id == actor.id,
    }


def _row(id, actor):
    try:
        return _visible(actor).select_related("client", "project", "content", "added_by").get(pk=id)
    except Communication.DoesNotExist as exc:
        raise NotFound("Communication not found") from exc


def _resolve(data, actor):
    try:
        client = Client.objects.filter(_client_scope(actor), pk=data["clientId"]).get()
    except Client.DoesNotExist as exc:
        raise NotFound("Client not found") from exc
    project = None
    if data.get("projectId"):
        try:
            project = Project.objects.filter(_project_scope(actor), pk=data["projectId"]).get()
        except Project.DoesNotExist as exc:
            raise ValidationError("Selected project was not found", code="INVALID_PROJECT") from exc
        if project.client_id != client.id:
            raise ValidationError("The selected project belongs to a different client", code="PROJECT_CLIENT_MISMATCH")
    content = None
    if data.get("contentId"):
        try:
            content = Content.objects.get(sheet_row_id=data["contentId"])
        except Content.DoesNotExist as exc:
            raise ValidationError("Selected content was not found", code="INVALID_CONTENT") from exc
        if not _admin(actor) and actor.id not in (content.assigned_to_id, content.designer_id):
            raise ValidationError("Selected content was not found", code="INVALID_CONTENT")
        if content.client_id != client.id:
            raise ValidationError("The selected content belongs to a different client", code="CONTENT_CLIENT_MISMATCH")
    return client, project, content


def list_communications(query, actor):
    rows = _visible(actor).select_related("client", "project", "content", "added_by")
    if query.get("search"):
        term = query["search"]
        rows = rows.filter(Q(message__icontains=term) | Q(notes__icontains=term) | Q(client__name__icontains=term) | Q(project__name__icontains=term) | Q(content__content_topic__icontains=term))
    for key, field in (("type", "comm_type"), ("client_id", "client_id"), ("project_id", "project_id"), ("added_by_id", "added_by_id")):
        if query.get(key):
            rows = rows.filter(**{field: query[key]})
    if query.get("content_id"):
        rows = rows.filter(content__sheet_row_id=query["content_id"])
    if query.get("from_date"):
        rows = rows.filter(comm_date__gte=query["from_date"])
    if query.get("to_date"):
        rows = rows.filter(comm_date__lte=query["to_date"])
    follow = query.get("follow_up")
    today = timezone.localdate()
    if follow == "due":
        rows = rows.filter(follow_up_date__isnull=False, follow_up_date__lte=today)
    elif follow == "upcoming":
        rows = rows.filter(follow_up_date__gt=today)
    elif follow == "any":
        rows = rows.filter(follow_up_date__isnull=False)
    page, limit = query.get("page", 1), query.get("limit", 20)
    total = rows.count()
    direction = "" if query.get("sort_dir") == "asc" else "-"
    selected = rows.order_by(f"{direction}comm_date", f"{direction}comm_time", f"{direction}id")[(page - 1) * limit:page * limit]
    return {"communications": [_shape(row, actor) for row in selected], "pagination": {"page": page, "limit": limit, "total": total, "totalPages": max(1, (total + limit - 1) // limit), "hasPrev": page > 1, "hasNext": page * limit < total}}


def get_communication(id, actor):
    return _shape(_row(id, actor), actor)


def _activity(actor, action, row, client):
    ActivityLog.objects.create(user_id=actor.id, action=action, entity_type="communication", entity_id=row.id, description=f"{action.removeprefix('CREATE_').removeprefix('UPDATE_').title()} {row.comm_type} record for {client.name}"[:255], created_at=timezone.now())


def create_communication(data, actor):
    client, project, content = _resolve(data, actor)
    if data.get("followUpDate") and data["followUpDate"] < data["commDate"]:
        raise ValidationError("The follow-up date cannot be before the communication date", code="INVALID_FOLLOW_UP")
    row = Communication.objects.create(
        client_id=client.id, project_id=project.id if project else None,
        content_id=content.id if content else None, comm_type=data["commType"],
        comm_date=data["commDate"], comm_time=data.get("commTime"),
        follow_up_date=data.get("followUpDate"), message=data.get("message"), notes=data.get("notes"),
        added_by_id=actor.id, created_at=timezone.now(), updated_at=timezone.now(),
    )
    row = Communication.objects.select_related("client", "project", "content", "added_by").get(pk=row.id)
    _activity(actor, "CREATE_COMMUNICATION", row, client)
    return _shape(row, actor)


def update_communication(id, data, actor):
    row = _row(id, actor)
    if not _admin(actor) and row.added_by_id != actor.id:
        raise PermissionDenied("Only the person who logged this communication, or an admin, can edit it", code="NOT_AUTHOR")
    merged = {"clientId": data.get("clientId", row.client_id), "projectId": data.get("projectId", row.project_id), "contentId": data.get("contentId", row.content.sheet_row_id if row.content_id else None)}
    client, project, content = _resolve(merged, actor)
    comm_date = data.get("commDate", row.comm_date)
    follow_up = data.get("followUpDate", row.follow_up_date)
    if follow_up and follow_up < comm_date:
        raise ValidationError("The follow-up date cannot be before the communication date", code="INVALID_FOLLOW_UP")
    for key, value in (("client_id", client.id), ("project_id", project.id if project else None), ("content_id", content.id if content else None)):
        setattr(row, key, value)
    for external, internal in (("commType", "comm_type"), ("commDate", "comm_date"), ("commTime", "comm_time"), ("followUpDate", "follow_up_date"), ("message", "message"), ("notes", "notes")):
        if external in data:
            setattr(row, internal, data[external])
    row.updated_at = timezone.now()
    row.save()
    row = Communication.objects.select_related("client", "project", "content", "added_by").get(pk=row.id)
    _activity(actor, "UPDATE_COMMUNICATION", row, client)
    return _shape(row, actor)
