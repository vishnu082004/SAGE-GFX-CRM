"""Video Editing employee workspace service unifying clients, projects, tasks, content deliverables, and revisions."""
from datetime import timedelta

from django.db.models import Count, Prefetch, Q
from django.utils import timezone

from apps.clients.services import serialize_client, visible_clients
from apps.common.models import ActivityLog, ClientEditorAssignment, Content, Project, ProjectMember, Revision, Task
from apps.content.services import list_all_revisions, serialize_content, visible_content
from apps.projects.services import _visible as visible_projects, serialize_project
from apps.tasks.services import EMPLOYEE_STATUSES, serialize_task

CLOSED_TASK_STATUSES = ("completed", "cancelled")
OPEN_PROJECT_STATUSES = ("not_started", "in_progress", "pending_approval", "revision_required")
CLOSED_CONTENT_STATUSES = ("published", "cancelled")


def video_editor_dashboard(actor, today=None):
    """Build the database-backed Video Editing workspace for the authenticated editor (or Admin)."""
    today = today or timezone.localdate()
    week_start = today - timedelta(days=6)

    assigned_client_ids = set(
        ClientEditorAssignment.objects.filter(user_id=actor.id).values_list("client_id", flat=True)
    )
    clients_qs = (
        visible_clients(actor)
        .annotate(
            project_count=Count("project", distinct=True),
            task_count=Count("task", filter=Q(task__assignee_id=actor.id), distinct=True),
        )
        .order_by("name", "id")
    )
    clients_list = [
        {
            **serialize_client(c, project_count=c.project_count, task_count=c.task_count),
            "assignedVia": "client_assignment" if c.id in assigned_client_ids else "task_or_content",
        }
        for c in clients_qs
    ]

    projects_qs = (
        visible_projects(actor)
        .select_related("client", "department", "created_by")
        .prefetch_related(
            Prefetch(
                "members",
                queryset=ProjectMember.objects.select_related("user", "user__department").order_by("assigned_at"),
            )
        )
        .order_by("end_date", "-updated_at", "id")
    )
    project_rows = list(projects_qs)
    project_ids = [p.id for p in project_rows]
    project_stats = {}
    if project_ids:
        for row in Task.objects.filter(project_id__in=project_ids).values("project_id", "status").annotate(count=Count("id")):
            pid = row["project_id"]
            bucket = project_stats.setdefault(pid, {"total": 0, "completed": 0, "summary": {}})
            bucket["total"] += row["count"]
            if row["status"] == "completed":
                bucket["completed"] += row["count"]
            bucket["summary"][row["status"]] = row["count"]

    projects_list = []
    for p in project_rows:
        st = project_stats.get(p.id, {"total": 0, "completed": 0, "summary": {}})
        team = [
            {"id": m.user_id, "name": m.user.name, "department": m.user.department.name if m.user.department_id else None}
            for m in p.members.all()
        ]
        projects_list.append(
            serialize_project(
                p,
                compact=True,
                task_count=st["total"],
                member_count=len(team),
                completed_count=st["completed"],
                task_status_summary=st["summary"],
                team=team,
            )
        )

    base_tasks = (
        Task.objects.filter(assignee_id=actor.id)
        .select_related("client", "project", "department", "assignee", "created_by", "content")
        .order_by("due_date", "-priority", "id")
    )
    open_tasks = list(base_tasks.exclude(status__in=CLOSED_TASK_STATUSES))
    recent_completed_qs = base_tasks.filter(status="completed", completed_at__date__gte=week_start).order_by("-completed_at")[:10]

    def _serialize_editor_task(t):
        data = serialize_task(t, compact=False)
        data["canChangeStatus"] = t.assignee_id == actor.id and t.status != "cancelled"
        data["allowedStatuses"] = list(EMPLOYEE_STATUSES) if data["canChangeStatus"] else []
        if t.content_id:
            data["content"] = {
                "id": t.content.sheet_row_id,
                "topic": t.content.content_topic,
                "contentType": t.content.content_type,
                "status": t.content.status,
            }
        else:
            data["content"] = None
        return data

    tasks_payload = [_serialize_editor_task(t) for t in open_tasks]
    completed_payload = [_serialize_editor_task(t) for t in recent_completed_qs]

    content_qs = (
        visible_content(actor)
        .exclude(status__in=CLOSED_CONTENT_STATUSES)
        .select_related("client", "assigned_to", "designer", "internal_reviewer")
        .order_by("design_deadline", "content_date", "id")
    )
    content_rows = list(content_qs)
    content_payload = [serialize_content(item) for item in content_rows]

    all_revisions = list_all_revisions(actor)
    open_revisions = [r for r in all_revisions if r["status"] in ("open", "in_progress")]

    recent_activity = [
        {
            "id": log["id"],
            "action": log["action"],
            "entityType": log["entity_type"],
            "description": log["description"],
            "createdAt": log["created_at"].isoformat() if log["created_at"] else None,
        }
        for log in ActivityLog.objects.filter(user_id=actor.id)
        .order_by("-created_at", "-id")
        .values("id", "action", "entity_type", "description", "created_at")[:10]
    ]

    profile = actor.profile
    local_hour = timezone.localtime().hour
    greeting = "Good morning" if local_hour < 12 else "Good afternoon" if local_hour < 18 else "Good evening"

    return {
        "today": today.isoformat(),
        "currentDate": today.isoformat(),
        "greeting": greeting,
        "employee": {
            "id": actor.id,
            "name": profile.get("name") or getattr(actor, "name", ""),
            "designation": profile.get("designation"),
            "role": (profile.get("role") or {}).get("name", "employee"),
            "department": (profile.get("department") or {}).get("name"),
        },
        "counts": {
            "assignedClients": len(clients_list),
            "assignedProjects": len(projects_list),
            "inProgressProjects": sum(1 for p in projects_list if p["status"] == "in_progress"),
            "reviewProjects": sum(1 for p in projects_list if p["status"] in ("pending_approval", "revision_required")),
            "completedProjects": sum(1 for p in projects_list if p["status"] == "completed"),
            "openTasks": len(open_tasks),
            "inProgressTasks": sum(1 for t in open_tasks if t.status == "in_progress"),
            "revisionTasks": sum(1 for t in open_tasks if t.status == "revision_required"),
            "underReviewTasks": sum(1 for t in open_tasks if t.status == "pending_approval"),
            "dueTodayTasks": sum(1 for t in open_tasks if t.due_date == today),
            "overdueTasks": sum(1 for t in open_tasks if t.due_date and t.due_date < today),
            "completedThisWeek": base_tasks.filter(status="completed", completed_at__date__gte=week_start).count(),
            "assignedContent": len(content_rows),
            "editingContent": sum(1 for c in content_rows if c.status == "in_production"),
            "awaitingSmmReview": sum(1 for c in content_rows if c.status == "smm_review"),
            "revisionRequestedContent": sum(1 for c in content_rows if c.status == "revision_requested"),
            "openRevisions": len(open_revisions),
        },
        "assignedClients": clients_list,
        "assignedProjects": projects_list,
        "tasks": tasks_payload,
        "recentlyCompletedTasks": completed_payload,
        "contentItems": content_payload,
        "revisions": open_revisions,
        "recentActivity": recent_activity,
    }
