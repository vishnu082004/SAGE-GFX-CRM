"""Database backed Content Calendar operations for the Django API."""
from django.db import transaction
from django.db.models import Max, Q
from django.utils import timezone
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError

from apps.common.models import (ActivityLog, Client, ClientApproval, ClientApprovalEvent,
                                Content, Department, Notification, Revision, Task, User)

HEADERS = ["ID", "Content Date", "Client", "Platform", "Topic"]
CONTENT_DEPARTMENTS = {"smm", "seo", "web development", "video editing", "videography"}


def _role(actor):
    return (actor.profile.get("role") or {}).get("name", "").lower()


def _department(actor):
    return (actor.profile.get("department") or {}).get("name", "")


def can_manage(actor, item=None):
    role, department = _role(actor), _department(actor).strip().lower()
    if role == "admin":
        return True
    if role == "department_manager" and department in CONTENT_DEPARTMENTS:
        return not item or (item.department or "").strip().lower() == department
    return department == "smm" and (not item or (item.department or "").strip().lower() == "smm")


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
        "notes": item.notes or "",
        "department": item.department, "assignedToId": item.assigned_to_id,
        "assignedTo": {"id": item.assigned_to_id, "name": item.assigned_to.name} if item.assigned_to_id else None,
        "priority": item.priority, "assetLink": item.asset_link, "draftLink": item.draft_link,
        "finalDeliveryLink": item.final_delivery_link, "publishedUrl": item.published_url,
        "status": item.status, "productionStatus": item.status, "approvalStatus": item.approval_status,
        "finalDeadline": item.final_deadline.isoformat() if item.final_deadline else None,
        "publishedDate": item.published_date.isoformat() if item.published_date else None,
        "feedback": item.feedback, "revisionCount": item.revision_count,
        "createdById": item.created_by_id, "updatedById": item.updated_by_id,
        "createdAt": item.created_at.isoformat() if item.created_at else None,
        "updatedAt": item.updated_at.isoformat() if item.updated_at else None,
    }


def list_content(actor, search=""):
    rows = visible_content(actor).select_related("client", "assigned_to").order_by("content_date", "id")
    if search:
        rows = rows.filter(Q(client__name__icontains=search) | Q(client_name__icontains=search) | Q(platform__icontains=search) | Q(content_topic__icontains=search) | Q(sheet_row_id__icontains=search))
    return {
        "items": [serialize_content(item) for item in rows], "headers": HEADERS,
        "canManage": can_manage(actor), "canCreate": can_create(actor), "canDelete": can_manage(actor),
        "sheet": "Content Calendar", "syncStatus": "not_configured",
        "syncWarning": "Master content is stored in the CRM database. Apps Script manages the separate department workspaces.",
    }


def _get(content_id, actor):
    try:
        return visible_content(actor).select_related("client", "assigned_to").get(sheet_row_id=content_id)
    except Content.DoesNotExist as exc:
        raise NotFound("Content record not found") from exc


def _activity(actor, action, item):
    ActivityLog.objects.create(user_id=actor.id, action=action, entity_type="content", entity_id=item.id,
                               description=f'{action.replace("_", " ").title()} content "{item.content_topic or "(untitled)"}"'[:255], created_at=timezone.now())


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
    now = timezone.now()
    with transaction.atomic():
        next_row = (Content.objects.aggregate(value=Max("sheet_row_id"))["value"] or 0) + 1
        data.setdefault("status", "planning")
        row = Content.objects.create(**data, client=client, client_name=None if client else client_name,
                                     sheet_row_id=next_row,
                                     approval_status="not_sent", created_by_id=actor.id, updated_by_id=actor.id, created_at=now, updated_at=now)
        _activity(actor, "CREATE_CONTENT", row)
    return row


def update_content(content_id, data, actor):
    row = _get(content_id, actor)
    if not can_manage(actor, row):
        raise PermissionDenied("You cannot edit this content record")
    data = dict(data)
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
    _validate_assignee(data.get("assigned_to_id", row.assigned_to_id), department)
    with transaction.atomic():
        for key, value in data.items():
            setattr(row, key, value)
        row.updated_at = timezone.now()
        row.updated_by_id = actor.id
        row.save()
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


def delete_content(content_id, actor):
    row = _get(content_id, actor)
    if not can_manage(actor, row):
        raise PermissionDenied("You cannot delete this content record")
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
            assignee_id = data.get("assigned_to_id") or item.assigned_to_id or item.designer_id
            _validate_assignee(assignee_id, item.department)
            department_id = Department.objects.filter(name__iexact=item.department or "").values_list("id", flat=True).first()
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
