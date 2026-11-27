from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from django.db.models import Q
from django.utils import timezone
from rest_framework.exceptions import NotFound

from apps.common.models import ActivityLog, User

ACTIONS = {
    "CREATE_CLIENT": ("Client created", "clients"), "UPDATE_CLIENT": ("Client updated", "clients"), "CLIENT_STATUS_CHANGE": ("Client status changed", "clients"), "DELETE_CLIENT": ("Client deleted", "clients"),
    "CREATE_PROJECT": ("Project created", "projects"), "UPDATE_PROJECT": ("Project updated", "projects"), "PROJECT_STATUS_CHANGE": ("Project status changed", "projects"), "UPDATE_PROJECT_TEAM": ("Project team changed", "projects"), "DELETE_PROJECT": ("Project deleted", "projects"),
    "CREATE_TASK": ("Task created", "tasks"), "UPDATE_TASK": ("Task updated", "tasks"), "TASK_ASSIGNED": ("Task assigned", "tasks"), "TASK_REASSIGNED": ("Task reassigned", "tasks"), "TASK_UNASSIGNED": ("Task unassigned", "tasks"), "TASK_STATUS_CHANGE": ("Task status changed", "tasks"), "TASK_PRIORITY_CHANGE": ("Task priority changed", "tasks"), "TASK_DEADLINE_CHANGE": ("Task deadline changed", "tasks"), "ADD_TASK_COMMENT": ("Task comment added", "tasks"), "DELETE_TASK": ("Task deleted", "tasks"), "PRODUCTION_TASK_CREATED": ("Production task created", "tasks"), "PRODUCTION_TASK_REASSIGNED": ("Production task reassigned", "tasks"),
    "CREATE_CONTENT": ("Content created", "content"), "UPDATE_CONTENT": ("Content updated", "content"), "DELETE_CONTENT": ("Content deleted", "content"), "CONTENT_SYNCED_FROM_SHEET": ("Content edited in Google Sheets", "content"), "CONTENT_SUBMIT_PLAN": ("Plan sent to client", "content"), "CONTENT_RECORD_PLAN_FEEDBACK": ("Plan feedback step", "content"), "CONTENT_ASSIGN_PRODUCTION": ("Production assigned", "content"), "CONTENT_SUBMIT_PRODUCTION": ("Production submitted", "content"), "CONTENT_SMM_REVIEW": ("SMM review step", "content"), "CONTENT_RECORD_FINAL_FEEDBACK": ("Final feedback step", "content"), "CONTENT_PUBLISH": ("Content published", "content"), "CONTENT_CANCEL": ("Content cancelled", "content"), "CLIENT_FEEDBACK_RECORDED": ("Client feedback recorded", "content"), "REVISION_REQUESTED": ("Revision requested", "content"), "APPROVAL_RECORDED": ("Approval recorded", "content"),
    "CREATE_COMMUNICATION": ("Communication logged", "communications"), "UPDATE_COMMUNICATION": ("Communication updated", "communications"), "EMPLOYEE_CREATED": ("Employee created", "employees"), "EMPLOYEE_INVITED": ("Employee invited", "employees"), "EMPLOYEE_UPDATED": ("Employee updated", "employees"), "EMPLOYEE_ROLE_CHANGED": ("Employee role changed", "employees"), "EMPLOYEE_DEPARTMENT_CHANGED": ("Employee department changed", "employees"), "EMPLOYEE_PASSWORD_CHANGED": ("Employee password changed", "employees"), "EMPLOYEE_PASSWORD_RESET_ISSUED": ("Employee password reset issued", "employees"), "EMPLOYEE_ACTIVATED": ("Employee activated", "employees"), "EMPLOYEE_DEACTIVATED": ("Employee deactivated", "employees"), "DEPARTMENT_CREATED": ("Department created", "employees"), "DEPARTMENT_UPDATED": ("Department updated", "employees"),
    "ATTENDANCE_LOGIN": ("Logged in", "attendance"), "ATTENDANCE_LOGOUT": ("Logged out", "attendance"), "ATTENDANCE_AUTO_CLOSED": ("Missed logout auto-closed", "attendance"), "ATTENDANCE_CORRECTED": ("Attendance corrected", "attendance"), "LOGIN_FAILED": ("Failed login", "attendance"), "REPORT_EXPORTED": ("Report exported", "reports"),
}
CATEGORIES = ("clients", "projects", "tasks", "content", "communications", "employees", "attendance", "reports")


def _link(entity_type, entity_id):
    if not entity_id:
        return None
    links = {"client": f"/clients/{entity_id}", "project": f"/projects/{entity_id}", "task": f"/tasks/{entity_id}", "user": f"/attendance/employees/{entity_id}", "content": "/content", "communication": "/communications", "department": "/departments"}
    return links.get(entity_type)


def _shape(row):
    label, category = ACTIONS.get(row.action, (row.action.replace("_", " ").lower(), "other"))
    return {"id": row.id, "action": row.action, "entityType": row.entity_type, "entityId": row.entity_id, "description": row.description, "ipAddress": row.ip_address, "createdAt": row.created_at.isoformat() if row.created_at else None, "user": {"id": row.user_id, "name": row.user.name, "employeeCode": row.user.employee_code} if row.user_id else None, "label": label, "category": category, "link": _link(row.entity_type, row.entity_id)}


def search(query):
    rows = ActivityLog.objects.select_related("user")
    if query.get("userId"):
        rows = rows.filter(user_id=query["userId"])
    if query.get("system"):
        rows = rows.filter(user_id__isnull=True)
    if query.get("action"):
        rows = rows.filter(action=query["action"])
    if query.get("category"):
        actions = [action for action, (_, category) in ACTIONS.items() if category == query["category"]]
        rows = rows.filter(action__in=actions)
        if query.get("action") and query["action"] not in actions:
            rows = rows.none()
    if query.get("entityType"):
        rows = rows.filter(entity_type=query["entityType"])
    if query.get("entityId"):
        rows = rows.filter(entity_id=query["entityId"])
    if query.get("search"):
        rows = rows.filter(description__icontains=query["search"])
    zone = ZoneInfo("Asia/Kolkata")
    if query.get("from_date"):
        rows = rows.filter(created_at__gte=datetime.combine(query["from_date"], datetime.min.time(), tzinfo=zone))
    if query.get("to_date"):
        rows = rows.filter(created_at__lt=datetime.combine(query["to_date"] + timedelta(days=1), datetime.min.time(), tzinfo=zone))
    page, limit = query.get("page", 1), query.get("limit", 50)
    total = rows.count()
    direction = "" if query.get("sort_dir") == "asc" else "-"
    selected = rows.order_by(f"{direction}created_at", f"{direction}id")[(page - 1) * limit:page * limit]
    return {"logs": [_shape(row) for row in selected], "pagination": {"page": page, "limit": limit, "total": total, "totalPages": max(1, (total + limit - 1) // limit), "hasPrev": page > 1, "hasNext": page * limit < total}}


def get_by_id(log_id):
    try:
        return _shape(ActivityLog.objects.select_related("user").get(pk=log_id))
    except ActivityLog.DoesNotExist as exc:
        raise NotFound("Activity log entry not found") from exc


def options():
    users = list(User.objects.order_by("name").values("id", "name", "status"))
    entities = sorted(set(ActivityLog.objects.exclude(entity_type__isnull=True).values_list("entity_type", flat=True)))
    actions = [{"action": action, "label": label, "category": category} for action, (label, category) in ACTIONS.items()]
    return {"categories": list(CATEGORIES), "actions": actions, "users": users, "entityTypes": entities}
