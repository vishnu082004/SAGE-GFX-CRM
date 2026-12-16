from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .serializers import LeadAgreementSerializer, LeadProposalSerializer, LeadProposalStatusSerializer, LeadSerializer
from .services import (
    create_lead,
    create_proposal,
    delete_lead,
    get_lead,
    list_leads,
    list_proposals,
    update_lead,
    update_proposal_status,
    update_proposal_agreement,
)


def _admin(request):
    if request.user.role.get("name", "").lower() != "admin":
        raise PermissionDenied("You do not have permission to access this resource")


def _ok(data, message, code=status.HTTP_200_OK):
    return Response({"success": True, "message": message, "data": data}, status=code)


@api_view(["GET", "POST"])
@permission_classes([IsAuthenticated])
def leads(request):
    _admin(request)
    if request.method == "POST":
        serializer = LeadSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        return _ok({"lead": create_lead(serializer.validated_data, request.user)}, "Lead created", status.HTTP_201_CREATED)
    return _ok({"leads": list_leads()}, "Leads")


@api_view(["GET", "PUT", "DELETE"])
@permission_classes([IsAuthenticated])
def lead_detail(request, lead_id):
    _admin(request)
    if request.method == "GET":
        return _ok({"lead": get_lead(lead_id)}, "Lead")
    if request.method == "DELETE":
        return _ok(delete_lead(lead_id, request.user), "Lead deleted")
    serializer = LeadSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    return _ok({"lead": update_lead(lead_id, serializer.validated_data, request.user)}, "Lead updated")


@api_view(["GET", "POST"])
@permission_classes([IsAuthenticated])
def lead_proposals(request, lead_id):
    _admin(request)
    if request.method == "GET":
        return _ok({"proposals": list_proposals(lead_id)}, "Lead proposal history")
    serializer = LeadProposalSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    return _ok(
        {"proposal": create_proposal(lead_id, serializer.validated_data, request.user)},
        "Proposal created",
        status.HTTP_201_CREATED,
    )


@api_view(["PATCH"])
@permission_classes([IsAuthenticated])
def lead_proposal_status(request, proposal_id):
    _admin(request)
    serializer = LeadProposalStatusSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    return _ok(
        {"proposal": update_proposal_status(proposal_id, serializer.validated_data["status"], request.user)},
        "Proposal status updated",
    )


@api_view(["PUT"])
@permission_classes([IsAuthenticated])
def lead_proposal_agreement(request, proposal_id):
    _admin(request)
    serializer = LeadAgreementSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    return _ok(
        {"proposal": update_proposal_agreement(proposal_id, serializer.validated_data, request.user)},
        "Proposal agreement updated",
    )
