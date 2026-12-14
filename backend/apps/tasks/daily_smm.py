"""Client and date scoped SMM checklist persistence."""
from datetime import date

from django.db import transaction
from django.db.models import Prefetch
from django.utils import timezone
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError

from apps.common.models import ActivityLog, Client, DailyChecklist, DailyChecklistItem


ACTIVITIES = (
    ("preparation", "Content Preparation", ("captions", "Prepare captions"), ("hashtags", "Research hashtags"), ("details", "Verify content details")),
    ("creative", "Creative Approval", ("submission", "Check editor submission"), ("creative", "Review creative output"), ("approval", "Confirm approval")),
    ("scheduling", "Scheduling", ("platform", "Select Instagram Reels"), ("schedule", "Schedule content"), ("date_time", "Verify scheduled date and time")),
    ("publishing", "Publishing", ("publish", "Publish content live"), ("url", "Add published post URL"), ("proof", "Upload proof screenshot")),
    ("post_publishing", "Post-Publishing", ("live", "Verify live post"), ("engagement", "Check engagement"), ("complete", "Mark Completed")),
)


def _can_use(actor):
    profile = actor.profile
    role = (profile.get("role") or {}).get("name", "").lower()
    department = (profile.get("department") or {}).get("name", "").lower()
    if role == "admin" or department == "smm":
        return
    raise PermissionDenied("Daily SMM checklists are available to Admin and SMM employees")


def _date(raw):
    if not raw:
        return timezone.localdate()
    if isinstance(raw, date):
        return raw
    try:
        return date.fromisoformat(raw)
    except (TypeError, ValueError) as exc:
        raise ValidationError({"date": "Use a valid date in YYYY-MM-DD format"}) from exc


def _ensure(client, checklist_date, actor):
    checklist, _ = DailyChecklist.objects.get_or_create(
        client=client, checklist_date=checklist_date,
        defaults={"created_by_id": actor.id, "updated_by_id": actor.id, "updated_at": timezone.now()},
    )
    existing = set(checklist.items.values_list("activity_key", "item_key"))
    initial = []
    for activity_order, (activity_key, activity_name, *items) in enumerate(ACTIVITIES, 1):
        for item_order, (item_key, item_name) in enumerate(items, 1):
            if (activity_key, item_key) not in existing:
                initial.append(DailyChecklistItem(
                    checklist=checklist, activity_key=activity_key, activity_name=activity_name,
                    activity_order=activity_order, item_key=item_key, item_name=item_name,
                    item_order=item_order, is_completed=False,
                ))
    if initial:
        DailyChecklistItem.objects.bulk_create(initial, ignore_conflicts=True)
    return checklist


def summarize_checklist_items(items):
    """Build deterministic 5-activity / 15-item summary for a checklist's items."""
    total_items = len(items)
    completed_items = sum(1 for row in items if row.is_completed)
    completed_activities = 0
    activities = []
    for activity_order, (key, name, *default_items) in enumerate(ACTIVITIES, 1):
        group = [row for row in items if row.activity_key == key]
        done = sum(1 for row in group if row.is_completed)
        if group and done == len(group):
            status = "completed"
            completed_activities += 1
        else:
            status = "in_progress" if done else "pending"
        activities.append({
            "key": key, "name": name, "order": activity_order, "status": status,
            "completed": done, "total": len(group) if group else len(default_items),
            "items": [{"key": row.item_key, "name": row.item_name, "completed": row.is_completed} for row in sorted(group, key=lambda value: value.item_order)],
        })
    return {
        "activities": activities,
        "completedItems": completed_items,
        "totalItems": total_items,
        "pendingItems": total_items - completed_items,
        "completedActivities": completed_activities,
        "totalActivities": len(ACTIVITIES),
        "progress": round(completed_activities * 100 / len(ACTIVITIES)),
    }


def list_clients(actor, raw_date=None):
    _can_use(actor)
    checklist_date = _date(raw_date)
    clients = Client.objects.filter(status="active").order_by("name")
    checklists = DailyChecklist.objects.filter(checklist_date=checklist_date).select_related("updated_by").prefetch_related(
        Prefetch("items", queryset=DailyChecklistItem.objects.order_by("activity_order", "item_order"))
    )
    by_client = {row.client_id: row for row in checklists}
    results = []
    for client in clients:
        checklist = by_client.get(client.id)
        items = list(checklist.items.all()) if checklist else []
        summary = summarize_checklist_items(items)
        results.append({
            "id": client.id, "name": client.name, "date": checklist_date.isoformat(),
            "completedActivities": summary["completedActivities"], "totalActivities": summary["totalActivities"],
            "completedItems": summary["completedItems"], "totalItems": 15,
            "progress": summary["progress"],
            "status": "completed" if summary["completedActivities"] == summary["totalActivities"] else "in_progress" if summary["completedItems"] else "pending",
            "updatedBy": {"id": checklist.updated_by_id, "name": checklist.updated_by.name} if checklist and checklist.updated_by_id else None,
            "updatedAt": checklist.updated_at.isoformat() if checklist and checklist.updated_at else None,
        })
    return {"date": checklist_date.isoformat(), "clients": results, "activeClients": len(results)}


def checklist_detail(client_id, actor, raw_date=None):
    _can_use(actor)
    try:
        client = Client.objects.get(pk=client_id, status="active")
    except Client.DoesNotExist as exc:
        raise NotFound("Active client not found") from exc
    checklist = _ensure(client, _date(raw_date), actor)
    items = list(checklist.items.order_by("activity_order", "item_order"))
    return {
        "id": checklist.id,
        "client": {"id": client.id, "name": client.name},
        "date": checklist.checklist_date.isoformat(),
        **summarize_checklist_items(items),
    }


@transaction.atomic
def save_checklist(client_id, checklist_date, changes, actor):
    _can_use(actor)
    try:
        client = Client.objects.get(pk=client_id, status="active")
    except Client.DoesNotExist as exc:
        raise NotFound("Active client not found") from exc
    checklist = _ensure(client, _date(checklist_date), actor)
    rows = {(row.activity_key, row.item_key): row for row in checklist.items.select_for_update()}
    if len(changes) != len(rows):
        raise ValidationError({"items": "Submit all checklist items exactly once"})
    seen = set()
    now = timezone.now()
    for change in changes:
        key = (change["activity_key"], change["item_key"])
        row = rows.get(key)
        if not row or key in seen:
            raise ValidationError({"items": "Checklist item keys are invalid or duplicated"})
        seen.add(key)
        completed = change["is_completed"]
        if row.is_completed != completed:
            row.is_completed = completed
            row.completed_at = now if completed else None
            row.save(update_fields=["is_completed", "completed_at"])
    checklist.updated_by_id = actor.id
    checklist.updated_at = now
    checklist.save(update_fields=["updated_by", "updated_at"])
    items = list(checklist.items.order_by("activity_order", "item_order"))
    summary = summarize_checklist_items(items)
    ActivityLog.objects.create(
        user_id=actor.id,
        action="UPDATE_DAILY_SMM_CHECKLIST",
        entity_type="client",
        entity_id=client.id,
        description=f'Updated daily SMM checklist for "{client.name}" ({checklist.checklist_date.isoformat()}): {summary["completedActivities"]}/5 activities ({summary["progress"]}%)'[:255],
        created_at=now,
    )
    return {"id": checklist.id, "client": {"id": client.id, "name": client.name}, "date": checklist.checklist_date.isoformat(), **summary}
