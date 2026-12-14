import re

from rest_framework import serializers

from apps.common.serializers import EnumField, OptionalDateField, OptionalTextField, PagingQuerySerializer, UpdateFieldsSerializer
from apps.common.models import Service, User

CLIENT_STATUSES = ("active", "inactive", "on_hold", "completed")
VIDEO_EDITOR_DEPARTMENTS = ("Video Editing", "Video & Reel Editing")


def _eligible_video_editors():
    return User.objects.filter(
        role__name="employee",
        department__name__in=VIDEO_EDITOR_DEPARTMENTS,
    )


class ClientNameField(serializers.CharField):
    default_error_messages = {"min_length": "Client name must be at least 2 characters", "max_length": "Client name must be at most 150 characters"}

    def __init__(self, **kwargs):
        super().__init__(min_length=2, max_length=150, trim_whitespace=True, **kwargs)


class ClientEmailField(serializers.EmailField):
    def __init__(self, **kwargs):
        super().__init__(max_length=150, trim_whitespace=True, required=False, allow_null=True, allow_blank=True, **kwargs)

    def to_internal_value(self, data):
        if isinstance(data, str) and data.strip() == "":
            return None
        return super().to_internal_value(data).lower()

    def run_validation(self, data=serializers.empty):
        if isinstance(data, str) and data.strip() == "":
            return None
        return super().run_validation(data)


class ClientPhoneField(serializers.CharField):
    default_error_messages = {"invalid": "Phone may only contain digits and + ( ) - characters", "max_length": "Phone must be at most 20 characters"}

    def __init__(self, **kwargs):
        super().__init__(max_length=20, trim_whitespace=True, required=False, allow_null=True, allow_blank=True, **kwargs)

    def to_internal_value(self, data):
        value = super().to_internal_value(data)
        if value == "":
            return None
        if not re.fullmatch(r"[0-9+()\s-]*", value):
            self.fail("invalid")
        return value

    def run_validation(self, data=serializers.empty):
        if isinstance(data, str) and data.strip() == "":
            return None
        return super().run_validation(data)


class ClientCreateSerializer(serializers.Serializer):
    name = ClientNameField()
    status = EnumField(values=CLIENT_STATUSES, label="Status", required=False)
    clientCode = OptionalTextField(max_length=20, label="Client code", source="client_code")
    contactPerson = OptionalTextField(max_length=100, label="Contact person", source="contact_person")
    email = ClientEmailField()
    phone = ClientPhoneField()
    address = OptionalTextField(max_length=2000, label="Address")
    startDate = OptionalDateField(label="Start date", source="start_date")
    notes = OptionalTextField(max_length=5000, label="Notes")
    serviceIds = serializers.PrimaryKeyRelatedField(source="service_ids", many=True, queryset=Service.objects.all(), required=False)
    editorIds = serializers.PrimaryKeyRelatedField(source="editor_ids", many=True, queryset=_eligible_video_editors(), required=False)


class ClientUpdateSerializer(UpdateFieldsSerializer):
    name = ClientNameField(required=False)
    status = EnumField(values=CLIENT_STATUSES, label="Status", required=False)
    clientCode = OptionalTextField(max_length=20, label="Client code", source="client_code")
    contactPerson = OptionalTextField(max_length=100, label="Contact person", source="contact_person")
    email = ClientEmailField()
    phone = ClientPhoneField()
    address = OptionalTextField(max_length=2000, label="Address")
    startDate = OptionalDateField(label="Start date", source="start_date")
    notes = OptionalTextField(max_length=5000, label="Notes")
    serviceIds = serializers.PrimaryKeyRelatedField(source="service_ids", many=True, queryset=Service.objects.all(), required=False)
    editorIds = serializers.PrimaryKeyRelatedField(source="editor_ids", many=True, queryset=_eligible_video_editors(), required=False)


class ClientStatusSerializer(serializers.Serializer):
    status = EnumField(values=CLIENT_STATUSES, label="Status")


class ClientListQuerySerializer(PagingQuerySerializer):
    search = serializers.CharField(max_length=100, trim_whitespace=True, required=False)
    status = EnumField(values=CLIENT_STATUSES, label="Status", required=False)
