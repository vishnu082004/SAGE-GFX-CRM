from rest_framework import serializers

from apps.common.serializers import OptionalTextField, UpdateFieldsSerializer

DEPARTMENT_NAMES = ("SMM", "SEO", "Web Development", "Designing", "Cinematographer")


class DepartmentNameField(serializers.CharField):
    default_error_messages = {"invalid": "Choose one of the five supported departments"}

    def __init__(self, **kwargs):
        super().__init__(max_length=100, trim_whitespace=True, **kwargs)

    def to_internal_value(self, data):
        value = super().to_internal_value(data)
        if value not in DEPARTMENT_NAMES:
            self.fail("invalid")
        return value


class DepartmentCreateSerializer(serializers.Serializer):
    name = DepartmentNameField()
    description = OptionalTextField(max_length=255, label="Description")


class DepartmentUpdateSerializer(UpdateFieldsSerializer):
    name = DepartmentNameField(required=False)
    description = OptionalTextField(max_length=255, label="Description")


class DepartmentListQuerySerializer(serializers.Serializer):
    search = serializers.CharField(max_length=100, trim_whitespace=True, required=False)
