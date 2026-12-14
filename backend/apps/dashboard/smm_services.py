"""SMM Employee dashboard and Admin SMM Team Management analytics."""
from datetime import timedelta

from django.db.models import Prefetch, Q
from django.utils import timezone

from apps.common.models import (
    ActivityLog,
    Attendance,
    Client,
    ClientService,
    Content,
    DailyChecklist,
    DailyChecklistItem,
    Department,
    Project,
    ProjectMember,
    Task,
    User,
)
from apps.content.services import visible_content
from apps.tasks.daily_smm import summarize_checklist_items
from apps.tasks.services import serialize_task

PENDING_TASK_STATUSES = ("to_do", "waiting", "pending_approval", "revision_required")
CLOSED_TASK_STATUSES = ("completed", "cancelled")
PENDING_APPROVAL_CONTENT_STATUSES = ("pending", "pending_client_response", "resubmitted")
AWAITING_CONTENT_WORKFLOW = ("plan_review", "smm_review", "final_review")


def smm_dashboard(actor, today=None):
    """Build the SMM employee dashboard from the authenticated user's authorized records."""
    today = today or timezone.localdate()
    content = visible_content(actor)
    open_content = content.exclude(status__in=("published", "cancelled"))
    today_posts = content.filter(content_date=today).exclude(status="cancelled")

    own_open_tasks = Task.objects.filter(assignee_id=actor.id).exclude(
        status__in=CLOSED_TASK_STATUSES
    ).distinct()
    upcoming_end = today + timedelta(days=7)
    task_rows = own_open_tasks.select_related(
        "client", "project", "department", "assignee", "created_by", "content"
    ).order_by("due_date", "id")

    editor_handoff_qs = (
        Task.objects.filter(
            Q(department__name__in=("Video Editing", "Video & Reel Editing", "Videography"))
            | Q(assignee__department__name__in=("Video Editing", "Video & Reel Editing", "Videography"))
        )
        .exclude(status__in=CLOSED_TASK_STATUSES)
        .select_related("client", "project", "department", "assignee", "created_by", "content")
        .order_by("due_date", "id")
        .distinct()
    )
    editor_handoff_rows = list(editor_handoff_qs)
    pending_editor_review = sum(1 for t in editor_handoff_rows if t.status == "pending_approval")

    today_total = today_posts.count()
    scheduled_today = today_posts.filter(
        Q(publishing_status__in=("scheduled", "published")) | Q(status__in=("approved", "published"))
    ).count()

    # Daily checklist summary for today (active clients)
    active_clients = Client.objects.filter(status="active").count()
    checklists = DailyChecklist.objects.filter(checklist_date=today).prefetch_related(
        Prefetch("items", queryset=DailyChecklistItem.objects.order_by("activity_order", "item_order"))
    )
    completed_checklists = 0
    completed_activities = 0
    for cl in checklists:
        summary = summarize_checklist_items(list(cl.items.all()))
        completed_activities += summary["completedActivities"]
        if summary["completedActivities"] == summary["totalActivities"]:
            completed_checklists += 1

    profile = actor.profile
    role_name = (profile.get("role") or {}).get("name", "employee")
    no_posts = scheduled_today == 0
    local_hour = timezone.localtime().hour
    greeting = "Good morning" if local_hour < 12 else "Good afternoon" if local_hour < 18 else "Good evening"

    return {
        "today": today.isoformat(),
        "currentDate": today.isoformat(),
        "employee": {
            "id": actor.id,
            "name": profile.get("name") or getattr(actor, "name", ""),
            "role": role_name,
            "department": (profile.get("department") or {}).get("name"),
        },
        "greeting": greeting,
        "publishingNotification": {
            "show": no_posts,
            "message": "No posts are scheduled for today." if no_posts else None,
        },
        "tasks": [serialize_task(task, compact=True) for task in task_rows[:8]],
        "editorTasks": [serialize_task(task, compact=True) for task in editor_handoff_rows[:8]],
        "dailyChecklist": {
            "date": today.isoformat(),
            "activeClients": active_clients,
            "completedClients": completed_checklists,
            "completedActivities": completed_activities,
            "totalActivities": active_clients * 5,
        },
        "counts": {
            "pendingApproval": content.filter(
                Q(approval_status__in=PENDING_APPROVAL_CONTENT_STATUSES) | Q(status__in=AWAITING_CONTENT_WORKFLOW)
            ).count(),
            "inProduction": content.filter(status="in_production").count(),
            "scheduledToday": scheduled_today,
            "todayTotal": today_total,
            "needsRevision": content.filter(status="revision_requested").count(),
            "totalOpen": open_content.count(),
            "dueToday": own_open_tasks.filter(due_date=today).count(),
            "highPriority": own_open_tasks.filter(priority__in=("high", "urgent")).count(),
            "upcoming": own_open_tasks.filter(due_date__gt=today, due_date__lte=upcoming_end).count(),
            "activeEditorTasks": len(editor_handoff_rows),
            "pendingEditorReview": pending_editor_review,
            "recentlyPublished": content.filter(
                status="published", published_date__gte=today - timedelta(days=6), published_date__lte=today
            ).count(),
        },
    }


def admin_smm_dashboard(filters, today=None):
    """Comprehensive database-driven SMM Team Management overview for Super Admins."""
    today = today or timezone.localdate()
    week_start = today - timedelta(days=today.weekday())
    selected_date = filters.get("date") or today
    employee_id = filters.get("employee_id")
    client_id = filters.get("client_id")
    status_filter = filters.get("status")
    date_from = filters.get("date_from")
    date_to = filters.get("date_to")

    smm_dept = Department.objects.filter(name__iexact="SMM").first()
    if smm_dept:
        all_smm_employees = list(
            User.objects.filter(department_id=smm_dept.id)
            .select_related("role", "department")
            .order_by("name")
        )
    else:
        all_smm_employees = []

    smm_emp_ids = [emp.id for emp in all_smm_employees]
    smm_emp_set = set(smm_emp_ids)
    active_smm_count = sum(1 for emp in all_smm_employees if emp.status == "active")

    # Bulk fetch attendance status for today and last activity per SMM employee (avoids N+1)
    working_today_ids = set(
        Attendance.objects.filter(
            user_id__in=smm_emp_ids, session_status="open", work_date=today
        ).values_list("user_id", flat=True)
    )
    last_activity_by_user = {}
    if smm_emp_ids:
        for log in (
            ActivityLog.objects.filter(user_id__in=smm_emp_ids)
            .order_by("-created_at", "-id")
            .values("user_id", "action", "description", "created_at")
        ):
            if log["user_id"] not in last_activity_by_user:
                last_activity_by_user[log["user_id"]] = {
                    "action": log["action"],
                    "description": log["description"],
                    "createdAt": log["created_at"].isoformat() if log["created_at"] else None,
                }

    # Base SMM tasks queryset
    if smm_dept:
        smm_task_scope = Q(department_id=smm_dept.id) | Q(assignee_id__in=smm_emp_ids) | Q(content__department__iexact="SMM")
    else:
        smm_task_scope = Q(content__department__iexact="SMM")

    base_tasks = Task.objects.filter(smm_task_scope).select_related(
        "client", "project", "department", "assignee", "created_by", "content"
    ).distinct()

    filtered_tasks = base_tasks
    if employee_id:
        filtered_tasks = filtered_tasks.filter(assignee_id=employee_id)
    if client_id:
        filtered_tasks = filtered_tasks.filter(client_id=client_id)
    if status_filter:
        filtered_tasks = filtered_tasks.filter(status=status_filter)
    if date_from:
        filtered_tasks = filtered_tasks.filter(
            Q(due_date__gte=date_from) | Q(due_date__isnull=True, created_at__date__gte=date_from)
        )
    if date_to:
        filtered_tasks = filtered_tasks.filter(
            Q(due_date__lte=date_to) | Q(due_date__isnull=True, created_at__date__lte=date_to)
        )

    task_list = list(filtered_tasks.order_by("due_date", "-updated_at", "id"))
    all_smm_tasks_unfiltered = list(base_tasks)

    # Real client <-> SMM employee relationships (ProjectMember, Task, Content) without inventing data
    emp_clients = {eid: {} for eid in smm_emp_ids}
    client_emps = {}

    def _link(uid, client_obj):
        if not uid or not client_obj or uid not in smm_emp_set:
            return
        emp_clients[uid][client_obj.id] = client_obj.name
        client_emps.setdefault(client_obj.id, {})[uid] = None

    for t in all_smm_tasks_unfiltered:
        if t.assignee_id and t.client_id:
            _link(t.assignee_id, t.client)

    for pm in ProjectMember.objects.filter(user_id__in=smm_emp_ids).select_related("project__client"):
        if pm.project_id and pm.project.client_id:
            _link(pm.user_id, pm.project.client)

    # Content records for SMM (and filtered content list)
    all_smm_content = list(
        Content.objects.filter(department__iexact="SMM")
        .select_related("client", "assigned_to", "designer")
        .order_by("content_date", "-updated_at", "id")
    )
    for c in all_smm_content:
        if c.client_id and c.assigned_to_id:
            _link(c.assigned_to_id, c.client)
        if c.client_id and c.designer_id:
            _link(c.designer_id, c.client)

    # Build SMM-associated client IDs
    smm_associated_client_ids = set(client_emps.keys())
    if smm_dept:
        smm_associated_client_ids.update(
            Project.objects.filter(department_id=smm_dept.id).values_list("client_id", flat=True)
        )
        smm_associated_client_ids.update(
            ClientService.objects.filter(service__department_id=smm_dept.id).values_list("client_id", flat=True)
        )
    smm_associated_client_ids.update(
        DailyChecklist.objects.values_list("client_id", flat=True)
    )

    # Active clients for daily checklist and client monitoring
    all_active_clients = list(Client.objects.filter(status="active").order_by("name"))
    active_client_ids = {c.id for c in all_active_clients}
    # Include active clients associated with SMM or all active clients for checklist monitoring
    checklists_qs = DailyChecklist.objects.filter(checklist_date=selected_date).select_related("updated_by").prefetch_related(
        Prefetch("items", queryset=DailyChecklistItem.objects.order_by("activity_order", "item_order"))
    )
    checklist_by_client = {row.client_id: row for row in checklists_qs}

    # If a checklist was updated by an SMM employee, record that real relationship too
    for cid, cl in checklist_by_client.items():
        if cl.updated_by_id in smm_emp_set:
            client_emps.setdefault(cid, {})[cl.updated_by_id] = None

    emp_name_map = {emp.id: emp.name for emp in all_smm_employees}

    # Employee stats from filtered tasks (so employee performance reflects filters)
    emp_stats = {
        eid: {
            "total": 0, "pending": 0, "inProgress": 0, "completed": 0,
            "overdue": 0, "completedToday": 0, "completedThisWeek": 0,
        }
        for eid in smm_emp_ids
    }
    for task in task_list:
        if task.assignee_id not in emp_stats:
            continue
        bucket = emp_stats[task.assignee_id]
        bucket["total"] += 1
        if task.status in PENDING_TASK_STATUSES:
            bucket["pending"] += 1
        elif task.status == "in_progress":
            bucket["inProgress"] += 1
        elif task.status == "completed":
            bucket["completed"] += 1
            if task.completed_at:
                cdate = timezone.localtime(task.completed_at).date()
                if cdate == today:
                    bucket["completedToday"] += 1
                if week_start <= cdate <= today:
                    bucket["completedThisWeek"] += 1
        if task.due_date and task.due_date < today and task.status not in CLOSED_TASK_STATUSES:
            bucket["overdue"] += 1

    employees_data = []
    for emp in all_smm_employees:
        if employee_id and emp.id != employee_id:
            continue
        st = emp_stats[emp.id]
        pct = round(st["completed"] * 100 / st["total"]) if st["total"] else 0
        employees_data.append({
            "id": emp.id,
            "employeeCode": emp.employee_code,
            "name": emp.name,
            "username": emp.username,
            "email": emp.email,
            "profileImage": emp.profile_image,
            "designation": emp.designation or "SMM Specialist",
            "department": emp.department.name if emp.department_id else "SMM",
            "departmentId": emp.department_id,
            "status": emp.status,
            "registrationStatus": emp.registration_status,
            "attendanceStatus": "Working" if emp.id in working_today_ids else "Not checked in",
            "assignedClients": [{"id": cid, "name": cname} for cid, cname in sorted(emp_clients[emp.id].items(), key=lambda x: x[1].lower())],
            "totalTasks": st["total"],
            "pendingTasks": st["pending"],
            "inProgressTasks": st["inProgress"],
            "completedTasks": st["completed"],
            "overdueTasks": st["overdue"],
            "tasksCompletedToday": st["completedToday"],
            "tasksCompletedThisWeek": st["completedThisWeek"],
            "completionPercentage": pct,
            "lastActivity": last_activity_by_user.get(emp.id),
        })

    # Filter content items by active filters
    filtered_content = []
    for item in all_smm_content:
        if client_id and item.client_id != client_id:
            continue
        if employee_id and item.assigned_to_id != employee_id and item.designer_id != employee_id:
            continue
        if date_from and item.content_date and item.content_date < date_from:
            continue
        if date_to and item.content_date and item.content_date > date_to:
            continue
        filtered_content.append(item)

    content_by_client = {}
    for item in filtered_content:
        if item.client_id:
            content_by_client.setdefault(item.client_id, []).append(item)

    content_counts = {
        "total": len(filtered_content),
        "pendingApproval": sum(
            1 for c in filtered_content
            if c.approval_status in PENDING_APPROVAL_CONTENT_STATUSES or c.status in AWAITING_CONTENT_WORKFLOW
        ),
        "inProduction": sum(1 for c in filtered_content if c.status == "in_production"),
        "approved": sum(
            1 for c in filtered_content
            if c.status == "approved" or c.approval_status in ("approved", "final_approved")
        ),
        "scheduled": sum(1 for c in filtered_content if c.publishing_status == "scheduled"),
        "published": sum(
            1 for c in filtered_content if c.status == "published" or c.publishing_status == "published"
        ),
        "revisionRequested": sum(1 for c in filtered_content if c.status == "revision_requested"),
        "cancelled": sum(1 for c in filtered_content if c.status == "cancelled"),
    }

    content_items = [
        {
            "id": c.sheet_row_id,
            "client": {"id": c.client_id, "name": c.client.name} if c.client_id else ({"id": None, "name": c.client_name} if c.client_name else None),
            "topic": c.content_topic or "",
            "platform": c.platform or "",
            "contentDate": c.content_date.isoformat() if c.content_date else None,
            "finalDeadline": c.final_deadline.isoformat() if c.final_deadline else None,
            "status": c.status,
            "approvalStatus": c.approval_status,
            "publishingStatus": c.publishing_status,
            "assignedTo": {"id": c.assigned_to_id, "name": c.assigned_to.name} if c.assigned_to_id else None,
            "designer": {"id": c.designer_id, "name": c.designer.name} if c.designer_id else None,
        }
        for c in filtered_content[:50]
    ]

    # Client-wise monitoring + daily checklist monitoring
    clients_data = []
    total_completed_daily_activities = 0
    completed_checklist_clients = 0
    in_progress_checklist_clients = 0
    pending_checklist_clients = 0

    for c in all_active_clients:
        if client_id and c.id != client_id:
            continue
        cl = checklist_by_client.get(c.id)
        items = list(cl.items.all()) if cl else []
        cl_summary = summarize_checklist_items(items)
        completed_act = cl_summary["completedActivities"]
        total_act = cl_summary["totalActivities"]
        total_completed_daily_activities += completed_act
        if completed_act == total_act:
            cl_status = "completed"
            completed_checklist_clients += 1
        elif cl_summary["completedItems"] > 0:
            cl_status = "in_progress"
            in_progress_checklist_clients += 1
        else:
            cl_status = "pending"
            pending_checklist_clients += 1

        c_content = content_by_client.get(c.id, [])
        latest_content = c_content[-1] if c_content else None
        assigned_emps = [
            {"id": uid, "name": emp_name_map[uid]}
            for uid in sorted(client_emps.get(c.id, {}).keys(), key=lambda u: emp_name_map.get(u, "").lower())
            if uid in emp_name_map
        ]

        # If employee filter is active, filter client rows to those assigned to the employee or with no filter
        if employee_id and not any(e["id"] == employee_id for e in assigned_emps) and not (cl and cl.updated_by_id == employee_id):
            continue

        clients_data.append({
            "id": c.id,
            "name": c.name,
            "clientCode": c.client_code,
            "status": c.status,
            "assignedEmployees": assigned_emps,
            "checklistDate": selected_date.isoformat(),
            "totalActivities": total_act,
            "completedActivities": completed_act,
            "pendingActivities": total_act - completed_act,
            "completedItems": cl_summary["completedItems"],
            "totalItems": 15,
            "pendingItems": 15 - cl_summary["completedItems"],
            "dailyProgress": cl_summary["progress"],
            "checklistStatus": cl_status,
            "activities": [
                {"key": a["key"], "name": a["name"], "status": a["status"], "completed": a["completed"], "total": a["total"]}
                for a in cl_summary["activities"]
            ],
            "lastUpdatedAt": cl.updated_at.isoformat() if cl and cl.updated_at else None,
            "lastUpdatedBy": {"id": cl.updated_by_id, "name": cl.updated_by.name} if cl and cl.updated_by_id else None,
            "contentCount": len(c_content),
            "latestContentStatus": latest_content.status if latest_content else None,
            "latestPublishingStatus": latest_content.publishing_status if latest_content else None,
        })

    # Task aggregates
    total_tasks_count = len(task_list)
    pending_tasks_count = sum(1 for t in task_list if t.status in PENDING_TASK_STATUSES)
    in_progress_tasks_count = sum(1 for t in task_list if t.status == "in_progress")
    completed_tasks_count = sum(1 for t in task_list if t.status == "completed")
    overdue_tasks_count = sum(
        1 for t in task_list if t.due_date and t.due_date < today and t.status not in CLOSED_TASK_STATUSES
    )
    due_today_tasks_count = sum(
        1 for t in task_list if t.due_date == today and t.status not in CLOSED_TASK_STATUSES
    )
    high_priority_tasks_count = sum(
        1 for t in task_list if t.priority in ("high", "urgent") and t.status not in CLOSED_TASK_STATUSES
    )

    total_daily_activities = len(clients_data) * 5
    overall_checklist_progress = (
        round(total_completed_daily_activities * 100 / total_daily_activities)
        if total_daily_activities
        else 0
    )

    smm_clients_count = len(smm_associated_client_ids & active_client_ids) or len(all_active_clients)

    return {
        "today": today.isoformat(),
        "date": selected_date.isoformat(),
        "department": {"id": smm_dept.id, "name": smm_dept.name} if smm_dept else None,
        "overview": {
            "totalSmmEmployees": len(all_smm_employees),
            "activeSmmEmployees": active_smm_count,
            "totalSmmClients": smm_clients_count,
            "activeClients": len(all_active_clients),
            "totalAssignedTasks": total_tasks_count,
            "pendingTasks": pending_tasks_count,
            "inProgressTasks": in_progress_tasks_count,
            "completedTasks": completed_tasks_count,
            "overdueTasks": overdue_tasks_count,
            "dueTodayTasks": due_today_tasks_count,
            "highPriorityTasks": high_priority_tasks_count,
            "pendingContentApprovals": content_counts["pendingApproval"],
            "contentInProduction": content_counts["inProduction"],
            "scheduledPosts": content_counts["scheduled"],
            "publishedContent": content_counts["published"],
            "completedDailyActivities": total_completed_daily_activities,
            "totalDailyActivities": total_daily_activities,
            "dailyChecklistProgress": overall_checklist_progress,
        },
        "employees": employees_data,
        "clients": clients_data,
        "dailyChecklists": {
            "date": selected_date.isoformat(),
            "totalClients": len(clients_data),
            "completedClients": completed_checklist_clients,
            "inProgressClients": in_progress_checklist_clients,
            "pendingClients": pending_checklist_clients,
            "completedActivities": total_completed_daily_activities,
            "totalActivities": total_daily_activities,
            "averageProgress": overall_checklist_progress,
            "clients": clients_data,
        },
        "content": {
            "counts": content_counts,
            "items": content_items,
        },
        "tasks": {
            "counts": {
                "total": total_tasks_count,
                "pending": pending_tasks_count,
                "inProgress": in_progress_tasks_count,
                "completed": completed_tasks_count,
                "overdue": overdue_tasks_count,
                "highPriority": high_priority_tasks_count,
                "dueToday": due_today_tasks_count,
            },
            "items": [serialize_task(t, compact=True) for t in task_list[:100]],
        },
        "options": {
            "employees": [
                {"id": emp.id, "name": emp.name, "employeeCode": emp.employee_code, "status": emp.status}
                for emp in all_smm_employees
            ],
            "clients": [
                {"id": c.id, "name": c.name, "clientCode": c.client_code}
                for c in all_active_clients
            ],
        },
    }
