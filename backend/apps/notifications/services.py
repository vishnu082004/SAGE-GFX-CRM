from django.utils import timezone
from rest_framework.exceptions import NotFound

from apps.common.models import Notification

LABELS = {
    "new_task": "New task", "task_assigned": "Task assigned", "reassignment": "Reassignment",
    "production_task": "Production task", "deadline_approaching": "Deadline approaching",
    "overdue": "Overdue", "approval_update": "Approval update",
    "revision_request": "Revision request", "task_completed": "Task completed",
}


def _shape(row):
    return {
        "id": row.id, "type": row.type, "title": row.title, "message": row.message,
        "isRead": row.is_read, "readAt": row.read_at.isoformat() if row.read_at else None,
        "createdAt": row.created_at.isoformat() if row.created_at else None,
        "label": LABELS.get(row.type, row.type),
        "link": "/employees" if row.title == "Employee registration request" else f"/tasks/{row.related_task_id}" if row.related_task_id else "/content/master" if row.related_content_id else None,
    }


def list_notifications(user, query):
    rows = Notification.objects.filter(user_id=user.id)
    if query.get("status") == "unread":
        rows = rows.filter(is_read=False)
    elif query.get("status") == "read":
        rows = rows.filter(is_read=True)
    if query.get("type"):
        rows = rows.filter(type=query["type"])
    page, limit = query.get("page", 1), query.get("limit", 20)
    total, unread_count = rows.count(), Notification.objects.filter(user_id=user.id, is_read=False).count()
    selected = rows.order_by("-created_at", "-id")[(page - 1) * limit:page * limit]
    return {"notifications": [_shape(row) for row in selected], "unreadCount": unread_count, "pagination": {"page": page, "limit": limit, "total": total, "totalPages": max(1, (total + limit - 1) // limit), "hasPrev": page > 1, "hasNext": page * limit < total}}


def unread_count(user):
    return Notification.objects.filter(user_id=user.id, is_read=False).count()


def set_read(user, notification_id, value):
    now = timezone.now()
    updated = Notification.objects.filter(pk=notification_id, user_id=user.id).update(is_read=value, read_at=now if value else None)
    if not updated:
        raise NotFound("Notification not found")
    row = Notification.objects.get(pk=notification_id)
    return {"notification": _shape(row), "unreadCount": unread_count(user)}


def mark_all_read(user):
    count = Notification.objects.filter(user_id=user.id, is_read=False).update(is_read=True, read_at=timezone.now())
    return {"updated": count, "unreadCount": 0}
