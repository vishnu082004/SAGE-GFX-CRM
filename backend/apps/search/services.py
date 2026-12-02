from django.db.models import Q
from django.utils import timezone

from apps.common.models import Client, Communication, Content, Project, Task, User
from apps.clients.services import visible_clients
from apps.projects.services import _visible as visible_projects
from apps.tasks.services import _visible as visible_tasks

GROUPS = ("clients", "projects", "tasks", "employees", "content", "communications")


def _rank(query, *fields):
    q = query.lower()
    values = [str(value).lower() for value in fields if value]
    if any(value == q for value in values):
        return 0
    if any(value.startswith(q) for value in values):
        return 1
    return 2


def _finish(rows, limit, query, fields):
    more = len(rows) > limit
    selected = sorted(enumerate(rows[:limit]), key=lambda item: (_rank(query, *fields(item[1])), item[0]))
    return {"items": [row for _, row in selected], "hasMore": more}


def search(query, actor):
    q, limit = query["q"], query.get("limit", 5)
    requested = query.get("types") or list(GROUPS)
    if actor.role.get("name", "").lower() != "admin":
        requested = [group for group in requested if group != "employees"]
    output = {}
    if "clients" in requested:
        rows = visible_clients(actor).filter(Q(name__icontains=q) | Q(client_code__icontains=q) | Q(contact_person__icontains=q) | Q(email__icontains=q) | Q(phone__icontains=q)).order_by("name")[:limit + 1]
        values = [{"id": r.id, "name": r.name, "clientCode": r.client_code, "contactPerson": r.contact_person, "status": r.status} for r in rows]
        output["clients"] = _finish(values, limit, q, lambda r: (r["name"], r["clientCode"]))
    if "projects" in requested:
        rows = visible_projects(actor).filter(Q(name__icontains=q) | Q(project_code__icontains=q) | Q(client__name__icontains=q)).select_related("client").order_by("-updated_at")[:limit + 1]
        values = [{"id": r.id, "name": r.name, "projectCode": r.project_code, "status": r.status, "client": {"name": r.client.name}} for r in rows]
        output["projects"] = _finish(values, limit, q, lambda r: (r["name"], r["projectCode"]))
    if "tasks" in requested:
        rows = visible_tasks(actor).filter(Q(title__icontains=q) | Q(task_code__icontains=q) | Q(description__icontains=q)).select_related("assignee", "client").order_by("-updated_at")[:limit + 1]
        values = [{"id": r.id, "title": r.title, "taskCode": r.task_code, "status": r.status, "priority": r.priority, "dueDate": r.due_date.isoformat() if r.due_date else None, "assignee": {"name": r.assignee.name} if r.assignee_id else None, "client": {"name": r.client.name} if r.client_id else None} for r in rows]
        output["tasks"] = _finish(values, limit, q, lambda r: (r["title"], r["taskCode"]))
    if "employees" in requested:
        rows = User.objects.filter(Q(name__icontains=q) | Q(username__icontains=q) | Q(email__icontains=q) | Q(employee_code__icontains=q) | Q(designation__icontains=q)).select_related("department").order_by("name")[:limit + 1]
        values = [{"id": r.id, "name": r.name, "employeeCode": r.employee_code, "designation": r.designation, "status": r.status, "department": {"name": r.department.name} if r.department_id else None} for r in rows]
        output["employees"] = _finish(values, limit, q, lambda r: (r["name"], r["employeeCode"]))
    if "content" in requested:
        rows = Content.objects.all()
        if actor.role.get("name", "").lower() != "admin" and (actor.profile.get("department") or {}).get("name") not in ("SMM", "SEO", "Web Development", "Video Editing", "Videography"):
            rows = rows.filter(Q(designer_id=actor.id) | Q(assigned_to_id=actor.id))
        rows = rows.filter(Q(content_topic__icontains=q) | Q(caption__icontains=q) | Q(client__name__icontains=q)).select_related("client").order_by("-content_date")[:limit + 1]
        values = [{"topic": r.content_topic, "contentDate": r.content_date.isoformat() if r.content_date else None, "platform": r.platform, "status": r.status, "client": {"name": r.client.name} if r.client_id else None} for r in rows]
        output["content"] = _finish(values, limit, q, lambda r: (r["topic"],))
    if "communications" in requested:
        rows = Communication.objects.all()
        if actor.role.get("name", "").lower() != "admin":
            rows = rows.filter(client__in=visible_clients(actor))
        rows = rows.filter(Q(message__icontains=q) | Q(notes__icontains=q) | Q(client__name__icontains=q) | Q(project__name__icontains=q)).select_related("client").order_by("-comm_date", "-id")[:limit + 1]
        values = [{"id": r.id, "commType": r.comm_type, "commDate": r.comm_date.isoformat() if r.comm_date else None, "message": r.message[:140] + "…" if r.message and len(r.message) > 140 else r.message, "client": {"id": r.client_id, "name": r.client.name}} for r in rows]
        output["communications"] = {"items": values[:limit], "hasMore": len(values) > limit}
    return {"query": q, "groups": output}
