"""Lead pipeline and proposal persistence services."""
from django.db import transaction
from django.utils import timezone
from decimal import Decimal, ROUND_HALF_UP
from rest_framework import serializers
from rest_framework.exceptions import NotFound

from apps.common.models import ActivityLog, Department, Lead, LeadProposal, User

FIELD_MAP = {
    "contactPerson": "contact_person",
    "estimatedValue": "estimated_value",
    "followUpDate": "follow_up_date",
    "departmentId": "department_id",
    "assignedToId": "assigned_to_id",
}


def serialize_proposal(row):
    return {
        "id": row.id,
        "title": row.title,
        "amount": str(row.amount) if row.amount is not None else None,
        "status": row.status,
        "deliveryChannel": row.delivery_channel,
        "sentAt": row.sent_at.isoformat() if row.sent_at else None,
        "notes": row.notes,
        "proposalData": row.proposal_data or {},
        "agreementData": row.agreement_data,
        "createdAt": row.created_at.isoformat() if row.created_at else None,
        "createdBy": {"id": row.created_by_id, "name": row.created_by.name} if row.created_by_id else None,
    }


def serialize_lead(row):
    proposals = getattr(row, "proposal_rows", [])
    return {
        "id": row.id,
        "name": row.name,
        "company": row.company,
        "contactPerson": row.contact_person,
        "email": row.email,
        "phone": row.phone,
        "whatsapp": row.whatsapp,
        "industry": row.industry,
        "source": row.source,
        "status": row.status,
        "estimatedValue": str(row.estimated_value) if row.estimated_value is not None else None,
        "followUpDate": row.follow_up_date.isoformat() if row.follow_up_date else None,
        "notes": row.notes,
        "department": {"id": row.department_id, "name": row.department.name} if row.department_id else None,
        "assignedTo": {"id": row.assigned_to_id, "name": row.assigned_to.name} if row.assigned_to_id else None,
        "proposals": [serialize_proposal(proposal) for proposal in proposals],
        "createdAt": row.created_at.isoformat() if row.created_at else None,
    }


def _validate_assignments(fields):
    if fields.get("department_id") and not Department.objects.filter(pk=fields["department_id"]).exists():
        raise serializers.ValidationError({"departmentId": "Choose a valid department."})
    if fields.get("assigned_to_id") and not User.objects.filter(pk=fields["assigned_to_id"], status="active").exists():
        raise serializers.ValidationError({"assignedToId": "Choose an active employee."})


def _log_lead(actor, action, entity_id, description):
    ActivityLog.objects.create(
        user_id=actor.id,
        action=action,
        entity_type="lead",
        entity_id=entity_id,
        description=description[:255],
        created_at=timezone.now(),
    )


def _get_lead(lead_id):
    try:
        row = Lead.objects.select_related("department", "assigned_to").prefetch_related(
            "proposals", "proposals__created_by"
        ).get(pk=lead_id)
    except Lead.DoesNotExist as exc:
        raise NotFound("Lead not found") from exc
    row.proposal_rows = list(row.proposals.all())
    return row


def list_leads():
    rows = Lead.objects.select_related("department", "assigned_to").prefetch_related(
        "proposals", "proposals__created_by"
    ).order_by("follow_up_date", "-created_at")
    result = []
    for row in rows:
        row.proposal_rows = list(row.proposals.all())
        result.append(serialize_lead(row))
    return result


def get_lead(lead_id):
    return serialize_lead(_get_lead(lead_id))


def create_lead(data, actor):
    fields = {FIELD_MAP.get(k, k): v for k, v in data.items()}
    _validate_assignments(fields)
    now = timezone.now()
    with transaction.atomic():
        row = Lead.objects.create(**fields, created_by_id=actor.id, created_at=now, updated_at=now)
        _log_lead(actor, "CREATE_LEAD", row.id, f'Created lead "{row.name}"')
    return serialize_lead(_get_lead(row.id))


def update_lead(lead_id, data, actor):
    row = _get_lead(lead_id)
    fields = {FIELD_MAP.get(k, k): v for k, v in data.items()}
    _validate_assignments(fields)
    with transaction.atomic():
        for key, value in fields.items():
            setattr(row, key, value)
        row.updated_at = timezone.now()
        row.save()
        _log_lead(actor, "UPDATE_LEAD", row.id, f'Updated lead "{row.name}" ({row.status})')
    return serialize_lead(_get_lead(row.id))


def delete_lead(lead_id, actor):
    row = _get_lead(lead_id)
    with transaction.atomic():
        _log_lead(actor, "DELETE_LEAD", row.id, f'Deleted lead "{row.name}"')
        LeadProposal.objects.filter(lead_id=row.id).delete()
        row.delete()
    return {"id": lead_id}


def list_proposals(lead_id):
    _get_lead(lead_id)
    rows = LeadProposal.objects.filter(lead_id=lead_id).select_related("created_by").order_by("-created_at", "-id")
    return [serialize_proposal(row) for row in rows]


def create_proposal(lead_id, data, actor):
    lead = _get_lead(lead_id)
    values = dict(data)
    status_value = values.pop("status", "draft")
    proposal_data = values.get("proposal_data") or {}
    if proposal_data:
        subtotal = sum(
            (Decimal(str(item["price"])) for item in proposal_data.get("services", []) if item.get("selected")),
            Decimal("0"),
        )
        discount = Decimal(str(proposal_data.get("discountPercent", 0)))
        values["amount"] = (subtotal * (Decimal("1") - discount / Decimal("100"))).quantize(
            Decimal("0.01"), rounding=ROUND_HALF_UP
        )
    now = timezone.now()
    with transaction.atomic():
        proposal = LeadProposal.objects.create(
            lead=lead,
            created_by_id=actor.id,
            status=status_value,
            sent_at=now if status_value == "sent" else None,
            agreement_data=_initial_agreement(proposal_data) if status_value == "accepted" else None,
            created_at=now,
            updated_at=now,
            **values,
        )
        if status_value == "sent" and lead.status in ("new", "contacted"):
            lead.status, lead.updated_at = "proposal", now
            lead.save(update_fields=["status", "updated_at"])
        _log_lead(actor, "CREATE_LEAD_PROPOSAL", lead.id, f'Added proposal "{proposal.title}" for lead "{lead.name}"')
    proposal = LeadProposal.objects.select_related("created_by").get(pk=proposal.pk)
    return serialize_proposal(proposal)


def update_proposal_status(proposal_id, status_value, actor):
    try:
        proposal = LeadProposal.objects.select_related("created_by", "lead").get(pk=proposal_id)
    except LeadProposal.DoesNotExist as exc:
        raise NotFound("Proposal not found") from exc
    now = timezone.now()
    with transaction.atomic():
        proposal.status, proposal.updated_at = status_value, now
        if status_value == "accepted" and not proposal.agreement_data:
            proposal.agreement_data = _initial_agreement(proposal.proposal_data or {})
        if status_value == "sent" and proposal.sent_at is None:
            proposal.sent_at = now
        proposal.save(update_fields=["status", "sent_at", "updated_at", "agreement_data"])
        if status_value == "sent" and proposal.lead.status in ("new", "contacted"):
            proposal.lead.status = "proposal"
            proposal.lead.updated_at = now
            proposal.lead.save(update_fields=["status", "updated_at"])
        _log_lead(actor, "UPDATE_LEAD_PROPOSAL", proposal.lead_id, f'Proposal "{proposal.title}" status -> {status_value}')
    return serialize_proposal(proposal)


def _initial_agreement(proposal_data):
    service_lines = [
        f"{item['name']}: INR {Decimal(str(item['price'])):,.2f} {item['unit']}"
        for item in proposal_data.get("services", [])
        if item.get("selected")
    ]
    contact = proposal_data.get("contactName", "")
    return {
        "effectiveDate": timezone.localdate().isoformat(),
        "customerName": contact,
        "customerCompany": proposal_data.get("company", ""),
        "customerFatherName": "",
        "customerAge": None,
        "customerAddress": "",
        "scopeText": "\n".join(service_lines),
        "lateFeePercent": None,
        "suspensionDays": None,
        "indemnitySurvivalYears": None,
        "discussionDays": None,
        "arbitrationDays": None,
        "arbitrationInstitution": "",
        "serviceProviderParagraph": "Sage GFX Digital Solutions, having its principal office at [enter provider address], hereinafter referred to as the Service Provider.",
    }


def update_proposal_agreement(proposal_id, data, actor):
    try:
        proposal = LeadProposal.objects.select_related("lead").get(pk=proposal_id)
    except LeadProposal.DoesNotExist as exc:
        raise NotFound("Proposal not found") from exc
    if proposal.status != "accepted":
        raise serializers.ValidationError({"status": "Accept the proposal before preparing its agreement."})
    agreement = dict(proposal.agreement_data or {})
    agreement.update(data)
    with transaction.atomic():
        proposal.agreement_data = agreement
        proposal.updated_at = timezone.now()
        proposal.save(update_fields=["agreement_data", "updated_at"])
        _log_lead(actor, "UPDATE_PROPOSAL_AGREEMENT", proposal.lead_id, f'Updated agreement for proposal "{proposal.title}"')
    return serialize_proposal(proposal)
