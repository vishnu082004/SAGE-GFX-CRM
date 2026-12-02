from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import PermissionDenied, NotFound
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.common.models import Lead

STATUSES = ("new", "contacted", "qualified", "proposal", "won", "lost")
FIELD_MAP = {"contactPerson": "contact_person", "estimatedValue": "estimated_value", "followUpDate": "follow_up_date"}


class LeadSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=150, trim_whitespace=True)
    company = serializers.CharField(max_length=150, required=False, allow_blank=True, allow_null=True)
    contactPerson = serializers.CharField(max_length=100, required=False, allow_blank=True, allow_null=True)
    email = serializers.EmailField(max_length=150, required=False, allow_blank=True, allow_null=True)
    phone = serializers.CharField(max_length=20, required=False, allow_blank=True, allow_null=True)
    source = serializers.CharField(max_length=100, required=False, allow_blank=True, allow_null=True)
    status = serializers.ChoiceField(choices=STATUSES, required=False)
    estimatedValue = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=0, required=False, allow_null=True)
    followUpDate = serializers.DateField(required=False, allow_null=True)
    notes = serializers.CharField(required=False, allow_blank=True, allow_null=True)

    def validate(self, attrs):
        if not attrs.get("name", "").strip():
            raise serializers.ValidationError({"name": "Lead name is required."})
        return attrs


def _admin(request):
    if request.user.role.get("name", "").lower() != "admin":
        raise PermissionDenied("You do not have permission to access this resource")


def _serialize(row):
    return {"id": row.id, "name": row.name, "company": row.company, "contactPerson": row.contact_person,
            "email": row.email, "phone": row.phone, "source": row.source, "status": row.status,
            "estimatedValue": str(row.estimated_value) if row.estimated_value is not None else None,
            "followUpDate": row.follow_up_date.isoformat() if row.follow_up_date else None,
            "notes": row.notes, "createdAt": row.created_at.isoformat() if row.created_at else None}


def _ok(data, message, code=status.HTTP_200_OK):
    return Response({"success": True, "message": message, "data": data}, status=code)


@api_view(["GET", "POST"])
@permission_classes([IsAuthenticated])
def leads(request):
    _admin(request)
    if request.method == "POST":
        serializer = LeadSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        fields = serializer.validated_data.copy()
        fields = {FIELD_MAP.get(k, k): v for k, v in fields.items()}
        now = timezone.now()
        row = Lead.objects.create(**fields, created_by_id=request.user.id, created_at=now, updated_at=now)
        return _ok({"lead": _serialize(row)}, "Lead created", status.HTTP_201_CREATED)
    rows = Lead.objects.order_by("follow_up_date", "-created_at")
    return _ok({"leads": [_serialize(row) for row in rows]}, "Leads")


@api_view(["PUT", "DELETE"])
@permission_classes([IsAuthenticated])
def lead_detail(request, lead_id):
    _admin(request)
    try:
        row = Lead.objects.get(pk=lead_id)
    except Lead.DoesNotExist as exc:
        raise NotFound("Lead not found") from exc
    if request.method == "DELETE":
        row.delete()
        return _ok({"id": lead_id}, "Lead deleted")
    serializer = LeadSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    fields = serializer.validated_data.copy()
    fields = {FIELD_MAP.get(k, k): v for k, v in fields.items()}
    for key, value in fields.items():
        setattr(row, key, value)
    row.updated_at = timezone.now()
    row.save()
    return _ok({"lead": _serialize(row)}, "Lead updated")
