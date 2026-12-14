"""Database backed Content Calendar operations for the Django API."""
import os
from datetime import date, timedelta
from zoneinfo import ZoneInfo

from django.db import transaction
from django.db.models import Max, Q
from django.utils import timezone
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError

from apps.common.models import (ActivityLog, Client, ClientApproval, ClientApprovalEvent,
                                ClientEditorAssignment, Content, ContentHistory, Department, Notification,
                                Revision, Task, User)
from .google_sheets import is_apps_script_configured

HEADERS = ["ID", "Content Date", "Client", "Platform", "Topic"]
CONTENT_DEPARTMENTS = {"smm", "seo", "web development", "video editing", "videography"}
CREATIVE_DEPARTMENTS = {"smm", "video editing", "video & reel editing", "videography", "designing", "cinematographer"}
VIDEO_EDITOR_DEPARTMENTS = ("video editing", "video & reel editing")
SMM_MANAGED_DEPARTMENTS = {"smm", "video editing", "video & reel editing", "videography"}


def _role(actor):
    return (actor.profile.get("role") or {}).get("name", "").lower()


def _department(actor):
    return (actor.profile.get("department") or {}).get("name", "")


def _is_video_editor(actor):
    return _department(actor).strip().lower() in VIDEO_EDITOR_DEPARTMENTS


def can_manage(actor, item=None):
    role, department = _role(actor), _department(actor).strip().lower()
    if role == "admin":
        return True
    if role == "department_manager" and department in CONTENT_DEPARTMENTS:
        return not item or (item.department or "").strip().lower() == department
    return department == "smm" and (
        not item or (item.department or "").strip().lower() in SMM_MANAGED_DEPARTMENTS
    )


def can_create(actor):
    return _role(actor) == "admin" or _department(actor).strip().lower() == "smm"


def visible_content(actor):
    if _role(actor) == "admin":
        return Content.objects.all()
    # SMM owns external client communication and must be able to review work
    # submitted by every production department.
    if _department(actor).strip().lower() == "smm":
        return Content.objects.all()
    if _role(actor) == "department_manager":
        department = _department(actor)
        return Content.objects.filter(department__iexact=department) if department else Content.objects.none()
    if _is_video_editor(actor):
        return Content.objects.filter(
            Q(assigned_to_id=actor.id)
            | Q(designer_id=actor.id)
            | (Q(department__in=("Video Editing", "Video & Reel Editing")) & Q(client__editor_assignments__user_id=actor.id))
        ).distinct()
    return Content.objects.filter(Q(assigned_to_id=actor.id) | Q(designer_id=actor.id))


def serialize_content(item):
    return {
        # Public IDs are the sheet row IDs. Internal CRM primary keys stay in
        # the database for foreign keys and are never returned to the browser.
        "id": item.sheet_row_id,
        "contentDate": item.content_date.isoformat() if item.content_date else None,
        "startDate": item.start_date.isoformat() if item.start_date else None,
        "dueDate": item.final_deadline.isoformat() if item.final_deadline else None,
        "client": {"id": item.client_id, "name": item.client.name} if item.client_id else None,
        "clientId": item.client_id,
        "clientName": item.client.name if item.client_id else item.client_name or "",
        "platform": item.platform or "", "topic": item.content_topic or "",
        "contentType": item.content_type, "description": item.content_description or "", "caption": item.caption or "",
        "campaign": item.campaign or "", "hashtags": item.hashtags or "", "keywords": item.keywords or "",
        "callToAction": item.call_to_action or "", "productionInstructions": item.production_instructions or "",
        "notes": item.notes or "",
        "department": item.department, "assignedToId": item.assigned_to_id,
        "assignedTo": {"id": item.assigned_to_id, "name": item.assigned_to.name} if item.assigned_to_id else None,
        "designerId": item.designer_id,
        "designer": {"id": item.designer_id, "name": item.designer.name} if item.designer_id else None,
        "internalReviewerId": item.internal_reviewer_id,
        "internalReviewer": {"id": item.internal_reviewer_id, "name": item.internal_reviewer.name} if item.internal_reviewer_id else None,
        "priority": item.priority, "assetLink": item.asset_link, "draftLink": item.draft_link,
        "finalDeliveryLink": item.final_delivery_link, "publishedUrl": item.published_url,
        "status": item.status, "productionStatus": item.status, "approvalStatus": item.approval_status,
        "publishingStatus": item.publishing_status, "publishingTime": item.publishing_time.strftime("%H:%M") if item.publishing_time else None,
        "internalApprovalRequired": item.internal_approval_required,
        "clientApprovalRequired": item.client_approval_required,
        "approvalDeadline": item.approval_deadline.isoformat() if item.approval_deadline else None,
        "designDeadline": item.design_deadline.isoformat() if item.design_deadline else None,
        "finalDeadline": item.final_deadline.isoformat() if item.final_deadline else None,
        "publishedDate": item.published_date.isoformat() if item.published_date else None,
        "feedback": item.feedback, "revisionCount": item.revision_count,
        "createdById": item.created_by_id, "updatedById": item.updated_by_id,
        "createdAt": item.created_at.isoformat() if item.created_at else None,
        "updatedAt": item.updated_at.isoformat() if item.updated_at else None,
    }


def list_content(actor, search=""):
    rows = visible_content(actor).select_related("client", "assigned_to", "designer", "internal_reviewer").order_by("content_date", "id")
    if search:
        rows = rows.filter(Q(client__name__icontains=search) | Q(client_name__icontains=search) | Q(platform__icontains=search) | Q(content_topic__icontains=search) | Q(sheet_row_id__icontains=search))
    return {
        "items": [serialize_content(item) for item in rows], "headers": HEADERS,
        "canManage": can_manage(actor), "canCreate": can_create(actor), "canDelete": can_manage(actor),
        "sheet": "Content Calendar", "syncStatus": "success",
        "syncWarning": "" if is_apps_script_configured() else "Master content is stored in the CRM database.",
    }


def _get(content_id, actor):
    try:
        return visible_content(actor).select_related("client", "assigned_to", "designer", "internal_reviewer").get(sheet_row_id=content_id)
    except Content.DoesNotExist as exc:
        raise NotFound("Content record not found") from exc


def _activity(actor, action, item):
    ActivityLog.objects.create(user_id=actor.id, action=action, entity_type="content", entity_id=item.id,
                               description=f'{action.replace("_", " ").title()} content "{item.content_topic or "(untitled)"}"'[:255], created_at=timezone.now())


def _clip_history(value):
    if value is None:
        return None
    text = str(value)
    return text if len(text) <= 255 else text[:252] + "..."


def _content_history(actor, item, field_name, old_val, new_val):
    if old_val == new_val:
        return
    ContentHistory.objects.create(
        content_id=item.id,
        changed_by_id=getattr(actor, "id", None),
        field_name=field_name[:50],
        old_value=_clip_history(old_val),
        new_value=_clip_history(new_val),
        changed_at=timezone.now(),
    )


def compute_production_deadline(final_deadline, *, today=None, weekly_off_days=None):
    """Compute production deadline = final_deadline - 2 days, adjusted for off days and compressed windows."""
    if final_deadline in (None, ""):
        raise ValidationError({"finalDeadline": "Set a final deadline before scheduling production."}, code="FINAL_DEADLINE_REQUIRED")
    if isinstance(final_deadline, date):
        final_date = final_deadline
    else:
        try:
            final_date = date.fromisoformat(str(final_deadline).strip())
        except ValueError as exc:
            raise ValidationError({"finalDeadline": f'"{final_deadline}" is not a valid date (use YYYY-MM-DD).'}, code="INVALID_DATE") from exc

    if today is None:
        zone = ZoneInfo(os.environ.get("BUSINESS_TIMEZONE", "Asia/Kolkata"))
        today_date = timezone.now().astimezone(zone).date()
    elif isinstance(today, date):
        today_date = today
    else:
        today_date = date.fromisoformat(str(today).strip())

    if final_date < today_date:
        raise ValidationError({"finalDeadline": f"The final deadline ({final_date.isoformat()}) has already passed."}, code="FINAL_DEADLINE_PASSED")

    if weekly_off_days is None:
        raw_off = os.environ.get("WEEKLY_OFF_DAYS", "0")
        off_days = {int(v.strip()) for v in raw_off.split(",") if v.strip().isdigit() and 0 <= int(v.strip()) <= 6}
    else:
        off_days = set(weekly_off_days)
    if len(off_days) >= 7:
        raise ValidationError({"finalDeadline": "Every weekday is configured as an off day."}, code="INVALID_CONFIG")

    raw_deadline = final_date - timedelta(days=2)
    deadline = raw_deadline
    while (deadline.isoweekday() % 7) in off_days:
        deadline -= timedelta(days=1)
    moved_for_off_day = deadline != raw_deadline

    compressed = False
    if deadline < today_date:
        deadline = today_date
        compressed = True

    days_left = (deadline - today_date).days
    priority = "urgent" if (compressed or days_left <= 1) else "high" if days_left <= 3 else "medium"
    notes = []
    if moved_for_off_day:
        notes.append(f"{raw_deadline.isoformat()} is a weekly off day, so production is due on the previous working day")
    if compressed:
        notes.append("Less than the standard 2-day production window remains, so production is due today")

    return {
        "finalDeadline": final_date.isoformat(),
        "productionDeadline": deadline.isoformat(),
        "rawDeadline": raw_deadline.isoformat(),
        "movedForOffDay": moved_for_off_day,
        "compressed": compressed,
        "daysLeft": days_left,
        "priority": priority,
        "notes": notes,
    }


def _sync_design_deadline(final_deadline):
    if not final_deadline:
        return None
    try:
        return date.fromisoformat(compute_production_deadline(final_deadline)["productionDeadline"])
    except ValidationError:
        return final_deadline - timedelta(days=2)


def create_content(data, actor):
    if not can_create(actor):
        raise PermissionDenied("Only authorized content managers can add calendar records")
    data = dict(data)
    client_name = data.pop("client_name", None)
    client_id = data.pop("client_id", None)
    client = Client.objects.filter(pk=client_id).first() if client_id else Client.objects.filter(name__iexact=client_name).first() if client_name else None
    if client_id and client is None:
        raise ValidationError({"clientId": "Selected client does not exist."})
    department = data.get("department") or _department(actor) or "SMM"
    if department not in {"SEO", "SMM", "Web Development", "Videography", "Video Editing"}:
        raise ValidationError({"department": "Choose one of the five active departments."})
    data["department"] = department
    _validate_assignee(data.get("assigned_to_id"), department)
    _validate_designer(data.get("designer_id"), department)
    _validate_reviewer(data.get("internal_reviewer_id"))
    now = timezone.now()
    design_deadline = _sync_design_deadline(data.get("final_deadline"))
    with transaction.atomic():
        next_row = (Content.objects.aggregate(value=Max("sheet_row_id"))["value"] or 0) + 1
        data.setdefault("status", "planning")
        row = Content.objects.create(**data, client=client, client_name=None if client else client_name,
                                     sheet_row_id=next_row, design_deadline=design_deadline,
                                     approval_status="not_sent", created_by_id=actor.id, updated_by_id=actor.id, created_at=now, updated_at=now)
        _content_history(actor, row, "created", None, f'Created "{row.content_topic or ""}"')
        _activity(actor, "CREATE_CONTENT", row)
    return row


def update_content(content_id, data, actor):
    row = _get(content_id, actor)
    if not can_manage(actor, row):
        raise PermissionDenied("You cannot edit this content record")
    data = dict(data)
    tracked = ("content_date", "start_date", "final_deadline", "department", "platform", "content_topic",
               "content_type", "status", "approval_status", "publishing_status", "priority", "assigned_to_id", "designer_id")
    before = {f: getattr(row, f) for f in tracked}
    if "client_id" in data:
        row.client = Client.objects.filter(pk=data.pop("client_id")).first()
        if row.client is None:
            raise ValidationError({"clientId": "Selected client does not exist."})
        row.client_name = None
    if "client_name" in data:
        name = data.pop("client_name")
        row.client = Client.objects.filter(name__iexact=name).first() if name else None
        row.client_name = None if row.client_id else name
    department = data.get("department", row.department)
    if department is not None and department not in {"SEO", "SMM", "Web Development", "Videography", "Video Editing"}:
        raise ValidationError({"department": "Choose one of the five active departments."})
    if _role(actor) == "department_manager" and "department" in data and (department or "").strip().lower() != _department(actor).strip().lower():
        raise PermissionDenied("Department managers cannot move content items outside their own department.")
    _validate_assignee(data.get("assigned_to_id", row.assigned_to_id), department)
    _validate_designer(data.get("designer_id", row.designer_id), department)
    _validate_reviewer(data.get("internal_reviewer_id", row.internal_reviewer_id))
    if "final_deadline" in data:
        data["design_deadline"] = _sync_design_deadline(data["final_deadline"])
    with transaction.atomic():
        for key, value in data.items():
            setattr(row, key, value)
        row.updated_at = timezone.now()
        row.updated_by_id = actor.id
        row.save()
        for f in tracked:
            after = getattr(row, f)
            if before[f] != after:
                _content_history(actor, row, f, before[f], after)
        _activity(actor, "UPDATE_CONTENT", row)
    return row


def _validate_assignee(user_id, department):
    if user_id is None:
        return
    user = User.objects.select_related("department").filter(pk=user_id, status="active").first()
    if not user:
        raise ValidationError({"assignedToId": "Choose an active employee."})
    if department and (not user.department_id or user.department.name != department):
        raise ValidationError({"assignedToId": "The assigned employee must belong to the selected department."})


def _validate_designer(user_id, department):
    if user_id is None:
        return
    user = User.objects.select_related("department").filter(pk=user_id, status="active").first()
    if not user:
        raise ValidationError({"designerId": "Choose an active editor or designer."})
    user_dept = (user.department.name if user.department_id else "").strip().lower()
    if department and user_dept != department.strip().lower() and user_dept not in CREATIVE_DEPARTMENTS:
        raise ValidationError({"designerId": "The creative editor must belong to the creative production team."})


def _validate_reviewer(user_id):
    if user_id is not None and not User.objects.filter(pk=user_id, status="active").exists():
        raise ValidationError({"internalReviewerId": "Choose an active reviewer."})


def content_detail_data(content_id, actor):
    item = _get(content_id, actor)
    history = [{
        "id": h.id,
        "fieldName": h.field_name,
        "oldValue": h.old_value,
        "newValue": h.new_value,
        "changedAt": h.changed_at.isoformat() if h.changed_at else None,
        "changedBy": {"id": h.changed_by_id, "name": h.changed_by.name} if h.changed_by_id else None,
    } for h in ContentHistory.objects.filter(content_id=item.id).select_related("changed_by").order_by("-changed_at", "-id")]
    revisions = list_revisions(content_id, actor)
    approvals = list_approvals(actor, content_id)
    manage = can_manage(actor, item)
    return {
        "item": serialize_content(item),
        "history": history,
        "revisions": revisions,
        "approvals": approvals,
        "permissions": {"canEdit": manage, "canDelete": manage, "actions": []},
    }


def delete_content(content_id, actor):
    row = _get(content_id, actor)
    if not can_manage(actor, row):
        raise PermissionDenied("You cannot delete this content record")
    with transaction.atomic():
        from apps.common.models import Communication
        Task.objects.filter(content_id=row.id).update(content_id=None)
        Communication.objects.filter(content_id=row.id).update(content_id=None)
        Notification.objects.filter(related_content_id=row.id).update(related_content_id=None)
        Revision.objects.filter(content_id=row.id).update(content_id=None)
        ClientApproval.objects.filter(content_id=row.id).delete()
        ContentHistory.objects.filter(content_id=row.id).delete()
        _activity(actor, "DELETE_CONTENT", row)
        row.delete()
    return {"id": content_id}


APPROVAL_RESPONSES = {"approved", "rejected", "changes_requested", "no_response", "follow_up_required"}


def _is_smm_or_admin(actor):
    return _role(actor) == "admin" or _department(actor).strip().lower() == "smm"


def _approval_visible(row, actor):
    if _is_smm_or_admin(actor):
        return True
    if _role(actor) == "department_manager":
        return (row.content.department or "").strip().lower() == _department(actor).strip().lower()
    return row.content.assigned_to_id == actor.id or row.content.designer_id == actor.id


def serialize_approval(row):
    return {
        "id": row.id, "client": {"id": row.client_id, "name": row.client.name},
        "contentId": row.content.sheet_row_id, "contentTitle": row.content.content_topic or "",
        "department": row.content.department, "submissionVersion": row.submission_version,
        "submissionLink": row.submission_link, "channel": row.communication_channel,
        "submittedBy": {"id": row.submitted_by_id, "name": row.submitted_by.name} if row.submitted_by_id else None,
        "submittedAt": row.submitted_at.isoformat() if row.submitted_at else None,
        "responseStatus": row.response_status, "clientFeedback": row.client_feedback,
        "responseDate": row.response_date.isoformat() if row.response_date else None,
        "smmEmployee": {"id": row.smm_employee_id, "name": row.smm_employee.name} if row.smm_employee_id else None,
        "revisionNumber": row.revision_number, "nextFollowUpDate": row.next_follow_up_date.isoformat() if row.next_follow_up_date else None,
        "finalApprovalDate": row.final_approval_date.isoformat() if row.final_approval_date else None,
        "correctionTaskId": row.correction_task_id,
        "responses": [{"id": event.id, "status": event.response_status,
                       "feedback": event.client_feedback,
                       "responseDate": event.response_date.isoformat() if event.response_date else None,
                       "smmEmployee": {"id": event.smm_employee_id, "name": event.smm_employee.name} if event.smm_employee_id else None,
                       "nextFollowUpDate": event.next_follow_up_date.isoformat() if event.next_follow_up_date else None}
                      for event in row.responses.select_related("smm_employee").order_by("response_date", "id")],
    }


def list_approvals(actor, content_id=None):
    rows = ClientApproval.objects.select_related("client", "content", "submitted_by", "smm_employee").order_by("-submitted_at", "-id")
    if content_id:
        rows = rows.filter(content__sheet_row_id=content_id)
    if not _is_smm_or_admin(actor):
        if _role(actor) == "department_manager":
            rows = rows.filter(content__department__iexact=_department(actor))
        else:
            rows = rows.filter(Q(content__assigned_to_id=actor.id) | Q(content__designer_id=actor.id))
    return [serialize_approval(row) for row in rows]


def submit_for_approval(content_id, data, actor):
    if not _is_smm_or_admin(actor):
        raise PermissionDenied("Only Admin or SMM can submit content to a client")
    item = Content.objects.select_related("client").filter(sheet_row_id=content_id).first()
    if not item:
        raise NotFound("Content record not found")
    if not item.client_id:
        raise ValidationError({"client": "Select a CRM client before recording an approval submission."})
    request_id = str(data.get("request_id") or "") or None
    if request_id:
        prior = ClientApproval.objects.filter(request_id=request_id).first()
        if prior:
            if prior.content_id != item.id:
                raise ValidationError({"requestId": "This request key was already used for different content."})
            return ClientApproval.objects.select_related("client", "content", "submitted_by", "smm_employee").get(pk=prior.pk)
    now = timezone.now()
    with transaction.atomic():
        version = (ClientApproval.objects.filter(content_id=item.id).aggregate(value=Max("submission_version"))["value"] or 0) + 1
        row = ClientApproval.objects.create(
            client_id=item.client_id, content_id=item.id, submission_version=version,
            request_id=request_id,
            submission_link=data.get("submission_link") or item.post_link,
            communication_channel=data.get("communication_channel", "other"),
            submitted_by_id=actor.id, smm_employee_id=actor.id if _role(actor) != "admin" else None,
            submitted_at=now, response_status="pending_client_response", revision_number=item.revision_count,
            next_follow_up_date=data.get("next_follow_up_date"), created_at=now, updated_at=now,
        )
        item.approval_status = "resubmitted" if version > 1 else "pending_client_response"
        item.status = "smm_review"
        item.updated_at = now
        item.save(update_fields=["approval_status", "status", "updated_at"])
        _content_history(actor, item, "approval_status", "not_sent", item.approval_status)
        _activity(actor, "SUBMIT_CONTENT_FOR_APPROVAL", item)
        if _role(actor) == "admin":
            for smm_user in User.objects.filter(status="active", department__name__iexact="SMM"):
                Notification.objects.get_or_create(
                    dedupe_key=f"client-approval-pending:{row.id}:{smm_user.id}",
                    defaults={"user_id": smm_user.id, "title": "Client approval pending",
                              "message": item.content_topic or "Content was submitted to a client.",
                              "type": "approval_update", "related_content_id": item.id,
                              "is_read": False, "created_at": now},
                )
    return ClientApproval.objects.select_related("client", "content", "submitted_by", "smm_employee").get(pk=row.pk)


@transaction.atomic
def record_client_response(approval_id, data, actor):
    if not _is_smm_or_admin(actor):
        raise PermissionDenied("Only Admin or SMM can record client responses")
    try:
        row = ClientApproval.objects.select_for_update().select_related("content", "client").get(pk=approval_id)
    except ClientApproval.DoesNotExist as exc:
        raise NotFound("Approval submission not found") from exc
    response = data["response_status"]
    feedback = data.get("client_feedback")
    if row.correction_task_id and row.response_status == "changes_requested" and response == "changes_requested" and row.client_feedback == feedback:
        return ClientApproval.objects.select_related("client", "content", "submitted_by", "smm_employee").get(pk=row.pk)
    now = timezone.now()
    item = row.content
    with transaction.atomic():
        row.response_status = response
        row.client_feedback = feedback
        row.response_date = now
        row.smm_employee_id = actor.id
        row.next_follow_up_date = data.get("next_follow_up_date")
        row.updated_at = now
        ClientApprovalEvent.objects.create(
            approval_id=row.id, response_status=response, client_feedback=row.client_feedback,
            response_date=now, smm_employee_id=actor.id,
            next_follow_up_date=row.next_follow_up_date, created_at=now,
        )
        if response == "approved":
            item.approval_status = "approved"
            if item.assigned_to_id:
                Notification.objects.get_or_create(
                    dedupe_key=f"client-approved:{row.id}:{item.assigned_to_id}",
                    defaults={"user_id": item.assigned_to_id, "title": "Client approved content",
                              "message": item.content_topic or "Client approval was recorded.",
                              "type": "approval_update", "related_content_id": item.id,
                              "is_read": False, "created_at": now},
                )
        elif response == "rejected":
            item.approval_status = "rejected"
        elif response == "changes_requested":
            item.approval_status = "changes_requested"
            if row.correction_task_id:
                item.updated_at = now
                item.save(update_fields=["approval_status", "updated_at"])
                row.save(update_fields=["response_status", "client_feedback", "response_date", "smm_employee_id", "next_follow_up_date", "updated_at"])
                return ClientApproval.objects.select_related("client", "content", "submitted_by", "smm_employee").get(pk=row.pk)
            number = item.revision_count + 1
            assignee_id = data.get("assigned_to_id") or item.designer_id or item.assigned_to_id
            _validate_designer(assignee_id, item.department)
            assigned_dept_id = (
                User.objects.filter(pk=assignee_id).values_list("department_id", flat=True).first()
                if assignee_id
                else None
            )
            department_id = assigned_dept_id or Department.objects.filter(name__iexact=item.department or "").values_list("id", flat=True).first()
            task = Task.objects.create(
                title=f"Client correction: {item.content_topic or 'Content'} (revision {number})"[:200],
                client_id=item.client_id, department_id=department_id, assignee_id=assignee_id,
                created_by_id=actor.id, content_id=item.id, due_date=data.get("next_follow_up_date"),
                priority="high", status="revision_required", description=row.client_feedback,
                created_at=now, updated_at=now,
            )
            revision = Revision.objects.create(
                content_id=item.id, task_id=task.id, revision_number=number, kind="final",
                feedback=row.client_feedback, submission_link=item.draft_link, submitted_by_id=actor.id, assigned_to_id=assignee_id,
                status="open", created_at=now, updated_at=now,
            )
            row.revision_number = revision.revision_number
            row.correction_task_id = task.id
            item.revision_count = number
            item.status = "revision_requested"
            if assignee_id:
                Notification.objects.get_or_create(
                    dedupe_key=f"client-correction:{row.id}:{assignee_id}",
                    defaults={"user_id": assignee_id, "title": "Client correction assigned", "message": row.client_feedback,
                              "type": "revision_request", "related_task_id": task.id, "related_content_id": item.id,
                              "is_read": False, "created_at": now},
                )
        else:
            item.approval_status = "pending_client_response" if response == "no_response" else "pending"
        item.updated_at = now
        item.save(update_fields=["approval_status", "status", "revision_count", "updated_at"])
        row.save()
        _activity(actor, "CLIENT_APPROVAL_RESPONSE", item)
    return ClientApproval.objects.select_related("client", "content", "submitted_by", "smm_employee").get(pk=row.pk)


def serialize_revision(row):
    return {
        "id": row.id, "contentId": row.content.sheet_row_id if row.content_id else None, "taskId": row.task_id,
        "contentTitle": row.content.content_topic if row.content_id else "",
        "clientName": row.content.client.name if row.content_id and row.content.client_id else row.content.client_name if row.content_id else "",
        "department": row.content.department if row.content_id else None,
        "revisionNumber": row.revision_number, "kind": row.kind, "feedback": row.feedback,
        "submissionLink": row.submission_link, "status": row.status,
        "assignedTo": {"id": row.assigned_to_id, "name": row.assigned_to.name} if row.assigned_to_id else None,
        "submittedBy": {"id": row.submitted_by_id, "name": row.submitted_by.name} if row.submitted_by_id else None,
        "createdAt": row.created_at.isoformat() if row.created_at else None,
        "completionDate": row.completion_date.isoformat() if row.completion_date else None,
    }


def list_revisions(content_id, actor):
    item = visible_content(actor).filter(sheet_row_id=content_id).first()
    if not item:
        raise NotFound("Content record not found")
    rows = Revision.objects.filter(content__sheet_row_id=content_id).select_related("content", "assigned_to", "submitted_by").order_by("revision_number", "id")
    return [serialize_revision(row) for row in rows]


def list_all_revisions(actor):
    allowed_content = visible_content(actor).values_list("id", flat=True)
    rows = Revision.objects.filter(content_id__in=allowed_content).select_related("content", "assigned_to", "submitted_by").order_by("-created_at", "-id")
    return [serialize_revision(row) for row in rows]


def submit_revision(content_id, submission_link, actor):
    item = Content.objects.filter(sheet_row_id=content_id).first()
    if not item:
        raise NotFound("Content record not found")
    role = _role(actor)
    department = _department(actor).strip().lower()
    if role != "admin" and not (role == "department_manager" and department == (item.department or "").strip().lower()) and actor.id not in (item.assigned_to_id, item.designer_id):
        raise PermissionDenied("Only the assigned employee, department manager, or Admin can submit this revision")
    revision = Revision.objects.filter(content_id=item.id, status__in=("open", "in_progress")).order_by("-revision_number", "-id").first()
    if not revision:
        raise ValidationError("There is no open correction revision for this content.")
    now = timezone.now()
    with transaction.atomic():
        revision.submission_link = submission_link
        revision.status = "completed"
        revision.completion_date = now
        revision.updated_at = now
        revision.save(update_fields=["submission_link", "status", "completion_date", "updated_at"])
        if revision.task_id:
            Task.objects.filter(pk=revision.task_id).update(status="completed", completed_at=now, updated_at=now)
        item.draft_link = submission_link
        item.final_delivery_link = submission_link
        item.post_link = submission_link
        item.status = "smm_review"
        item.updated_by_id = actor.id
        item.updated_at = now
        item.save(update_fields=["draft_link", "final_delivery_link", "post_link", "status", "updated_by_id", "updated_at"])
        smm_users = User.objects.filter(status="active", department__name__iexact="SMM")
        for user in smm_users:
            Notification.objects.get_or_create(
                dedupe_key=f"revision-submitted:{revision.id}:{user.id}",
                defaults={"user_id": user.id, "title": "Revised content submitted for SMM review",
                          "message": item.content_topic or "Revised content is ready for review.",
                          "type": "approval_update", "related_task_id": revision.task_id,
                          "related_content_id": item.id, "is_read": False, "created_at": now},
            )
    return Revision.objects.select_related("assigned_to", "submitted_by").get(pk=revision.pk)


def _is_assigned_editor(actor, item):
    if _role(actor) == "admin":
        return True
    department = _department(actor).strip().lower()
    if _role(actor) == "department_manager" and department in (
        (item.department or "").strip().lower(),
        *VIDEO_EDITOR_DEPARTMENTS,
    ):
        return True
    if actor.id in (item.designer_id, item.assigned_to_id):
        return True
    if _is_video_editor(actor) and (item.department or "").strip().lower() in VIDEO_EDITOR_DEPARTMENTS and item.client_id:
        return ClientEditorAssignment.objects.filter(client_id=item.client_id, user_id=actor.id).exists()
    return False


def editor_submit_content(content_id, data, actor):
    """Allow an assigned Video Editor (or manager/Admin) to update render links, notes, and move work to production/review."""
    item = Content.objects.select_related("client", "assigned_to", "designer").filter(sheet_row_id=content_id).first()
    if not item:
        raise NotFound("Content record not found")
    if not _is_assigned_editor(actor, item):
        raise PermissionDenied("Only the assigned video editor, department manager, or Admin can submit edits for this content")
    if item.status in ("published", "cancelled"):
        raise ValidationError({"status": f'Cannot modify creative delivery after content is marked "{item.status}".'})

    next_status = data.get("status")
    draft_link = data.get("draft_link")
    final_link = data.get("final_delivery_link")
    notes = data.get("notes")
    submission_link = final_link or draft_link or item.final_delivery_link or item.draft_link
    if next_status == "smm_review" and not (submission_link or "").strip():
        raise ValidationError({"finalDeliveryLink": "Attach a draft or final render link before submitting to SMM review."})

    now = timezone.now()
    tracked = ("status", "draft_link", "final_delivery_link", "notes")
    before = {field: getattr(item, field) for field in tracked}

    with transaction.atomic():
        if "draft_link" in data:
            item.draft_link = draft_link or None
        if "final_delivery_link" in data:
            item.final_delivery_link = final_link or None
        if "notes" in data:
            item.notes = notes
        if next_status:
            item.status = next_status
        elif final_link or draft_link:
            if item.status == "planning":
                item.status = "in_production"

        item.updated_by_id = actor.id
        item.updated_at = now
        item.save(update_fields=["status", "draft_link", "final_delivery_link", "notes", "updated_by_id", "updated_at"])

        for field in tracked:
            after = getattr(item, field)
            if before[field] != after:
                _content_history(actor, item, field, before[field], after)

        if item.status == "smm_review" and submission_link:
            open_revision = Revision.objects.filter(content_id=item.id, status__in=("open", "in_progress")).order_by("-revision_number", "-id").first()
            if open_revision:
                open_revision.submission_link = submission_link
                open_revision.status = "completed"
                open_revision.completion_date = now
                open_revision.updated_at = now
                open_revision.save(update_fields=["submission_link", "status", "completion_date", "updated_at"])
                if open_revision.task_id:
                    Task.objects.filter(pk=open_revision.task_id).update(status="completed", completed_at=now, updated_at=now)

        _activity(actor, "EDITOR_CONTENT_SUBMITTED" if item.status == "smm_review" else "UPDATE_CONTENT", item)

        if item.status == "smm_review" and before["status"] != "smm_review":
            recipient_ids = set(User.objects.filter(status="active", department__name__iexact="SMM").values_list("id", flat=True))
            if item.assigned_to_id:
                recipient_ids.add(item.assigned_to_id)
            recipient_ids.discard(actor.id)
            for uid in recipient_ids:
                Notification.objects.create(
                    user_id=uid,
                    title="Video edit submitted for SMM review",
                    message=item.content_topic or "A video editor submitted an updated cut for review.",
                    type="approval_update",
                    related_content_id=item.id,
                    is_read=False,
                    created_at=now,
                )
    return _get(content_id, actor)


def finalize_approval(approval_id, actor):
    if not _is_smm_or_admin(actor):
        raise PermissionDenied("Only Admin or SMM can finalize client approval")
    try:
        row = ClientApproval.objects.select_related("content").get(pk=approval_id)
    except ClientApproval.DoesNotExist as exc:
        raise NotFound("Approval submission not found") from exc
    if row.response_status != "approved":
        raise ValidationError("Record an approved client response before finalizing content")
    now = timezone.now()
    with transaction.atomic():
        row.response_status = "final_approved"
        row.final_approval_date = now
        row.updated_at = now
        row.save(update_fields=["response_status", "final_approval_date", "updated_at"])
        ClientApprovalEvent.objects.create(
            approval_id=row.id, response_status="final_approved", response_date=now,
            smm_employee_id=actor.id, created_at=now,
        )
        Content.objects.filter(pk=row.content_id).update(approval_status="final_approved", status="approved", updated_at=now)
        if row.content.assigned_to_id:
            Notification.objects.get_or_create(
                dedupe_key=f"final-approval:{row.id}:{row.content.assigned_to_id}",
                defaults={"user_id": row.content.assigned_to_id, "title": "Final client approval recorded",
                          "message": row.content.content_topic or "Content is ready for publishing.",
                          "type": "approval_update", "related_content_id": row.content_id,
                          "is_read": False, "created_at": now},
            )
    return ClientApproval.objects.select_related("client", "content", "submitted_by", "smm_employee").get(pk=row.pk)
