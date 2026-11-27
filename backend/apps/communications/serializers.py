import re
from datetime import date

from rest_framework import serializers

from apps.common.serializers import PagingQuerySerializer

COMM_TYPES = ("whatsapp", "phone", "email", "meeting", "other")


class OptionalDateField(serializers.Field):
    def to_internal_value(self, value):
        if value in (None, ""):
            return None
        if not isinstance(value, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
            raise serializers.ValidationError("Date must be YYYY-MM-DD")
        try:
            return date.fromisoformat(value)
        except ValueError as exc:
            raise serializers.ValidationError("Date is not a real calendar date") from exc

    def to_representation(self, value):
        return value.isoformat() if value else None


class OptionalText(serializers.CharField):
    def __init__(self, max_length=10000, **kwargs):
        super().__init__(max_length=max_length, required=False, allow_null=True, allow_blank=True, trim_whitespace=True, **kwargs)

    def to_internal_value(self, data):
        value = super().to_internal_value(data)
        return value or None

    def run_validation(self, data=serializers.empty):
        if isinstance(data, str) and data.strip() == "":
            return None
        return super().run_validation(data)


class CommunicationCreateSerializer(serializers.Serializer):
    clientId = serializers.IntegerField(min_value=1)
    projectId = serializers.IntegerField(min_value=1, required=False, allow_null=True)
    contentId = serializers.IntegerField(min_value=1, required=False, allow_null=True)
    commType = serializers.ChoiceField(choices=COMM_TYPES)
    commDate = OptionalDateField()
    commTime = serializers.TimeField(required=False, allow_null=True, input_formats=["%H:%M"])
    followUpDate = OptionalDateField(required=False, allow_null=True)
    message = OptionalText()
    notes = OptionalText()

    def validate(self, attrs):
        if not attrs.get("message") and not attrs.get("notes"):
            raise serializers.ValidationError({"message": ["Enter a message or notes"]})
        if attrs.get("followUpDate") and attrs["followUpDate"] < attrs["commDate"]:
            raise serializers.ValidationError({"followUpDate": ["The follow-up date cannot be before the communication date"]})
        return attrs


class CommunicationUpdateSerializer(CommunicationCreateSerializer):
    clientId = serializers.IntegerField(min_value=1, required=False)
    commType = serializers.ChoiceField(choices=COMM_TYPES, required=False)
    commDate = OptionalDateField(required=False)

    def validate(self, attrs):
        if not attrs:
            raise serializers.ValidationError("Provide at least one field to update")
        return attrs


class CommunicationListQuerySerializer(PagingQuerySerializer):
    search = serializers.CharField(max_length=100, trim_whitespace=True, required=False)
    type = serializers.ChoiceField(choices=COMM_TYPES, required=False)
    clientId = serializers.IntegerField(min_value=1, required=False, source="client_id")
    projectId = serializers.IntegerField(min_value=1, required=False, source="project_id")
    contentId = serializers.IntegerField(min_value=1, required=False, source="content_id")
    addedById = serializers.IntegerField(min_value=1, required=False, source="added_by_id")
    fromDate = OptionalDateField(required=False, source="from_date")
    toDate = OptionalDateField(required=False, source="to_date")
    followUp = serializers.ChoiceField(choices=("due", "upcoming", "any"), required=False, source="follow_up")
