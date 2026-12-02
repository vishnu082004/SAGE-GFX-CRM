"""Canonical department operations ported from department.service.js."""
from django.db import transaction
from django.db.models import Count
from django.utils import timezone
from rest_framework.exceptions import NotFound, ValidationError

from apps.common.models import ActivityLog, Department

DEPARTMENTS = ("SEO", "SMM", "Web Development", "Videography", "Video Editing")


def serialize_department(row):
    return {
        "id": row.id, "name": row.name, "description": row.description,
        "createdAt": row.created_at.isoformat() if row.created_at else None,
        "updatedAt": row.updated_at.isoformat() if row.updated_at else None,
        "employeeCount": getattr(row, "employee_count", 0),
        "projectCount": getattr(row, "project_count", 0),
        "serviceCount": getattr(row, "service_count", 0),
    }


def _query(search=None):
    rows = Department.objects.filter(name__in=DEPARTMENTS)
    if search:
        rows = rows.filter(name__icontains=search)
    return rows.annotate(
        employee_count=Count("user", distinct=True),
        project_count=Count("project", distinct=True),
        service_count=Count("service", distinct=True),
    )


def list_departments(search=None):
    rows = list(_query(search))
    return sorted(rows, key=lambda row: DEPARTMENTS.index(row.name))


def get_department(department_id):
    try:
        return _query().get(pk=department_id)
    except Department.DoesNotExist as exc:
        raise NotFound("Department not found") from exc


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
