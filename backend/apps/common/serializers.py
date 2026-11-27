"""Reusable request fields ported from legacy Zod validators."""
from datetime import date, datetime
import re

from rest_framework import serializers


class OptionalTextField(serializers.CharField):
    def __init__(self, *, max_length, label, **kwargs):
        self.label_for_error = label
        super().__init__(
            max_length=max_length,
            required=False,
            allow_null=True,
            allow_blank=True,
            trim_whitespace=True,
            error_messages={"max_length": f"{label} must be at most {max_length} characters"},
            **kwargs,
        )

    def to_internal_value(self, data):
        value = super().to_internal_value(data)
        return value or None

    def run_validation(self, data=serializers.empty):
        if isinstance(data, str) and data.strip() == "":
            return None
        return super().run_validation(data)


class OptionalDateField(serializers.Field):
    default_error_messages = {"invalid": "{label} must be a valid date"}

    def __init__(self, *, label, **kwargs):
        self.date_label = label
        super().__init__(required=False, allow_null=True, **kwargs)

    def to_internal_value(self, value):
        if value is None or value == "":
            return None
        if not isinstance(value, str):
            self.fail("invalid", label=self.date_label)
        value = value.strip()
        try:
            if re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
                return date.fromisoformat(value)
            parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
            return parsed.date()
        except ValueError:
            self.fail("invalid", label=self.date_label)

    def to_representation(self, value):
        return value.isoformat() if value else None


class PositiveIdField(serializers.IntegerField):
    default_error_messages = {
        "invalid": "{label} must be a number",
        "min_value": "{label} is required",
        "max_value": "Invalid id",
    }

    def __init__(self, *, label="id", required=True, allow_null=False, **kwargs):
        self.id_label = label
        super().__init__(
            min_value=1,
            max_value=2147483647,
            required=required,
            allow_null=allow_null,
            error_messages={
                "invalid": f"{label} must be a number",
                "min_value": f"{label} is required",
                "max_value": "Invalid id",
            },
            **kwargs,
        )


class NullableIdField(PositiveIdField):
    def __init__(self, **kwargs):
        super().__init__(required=False, allow_null=True, **kwargs)

    def run_validation(self, data=serializers.empty):
        if data == "":
            data = None
        return super().run_validation(data)


class BoolQueryField(serializers.ChoiceField):
    def __init__(self, **kwargs):
        super().__init__(choices=("true", "false"), **kwargs)

    def to_internal_value(self, data):
        value = super().to_internal_value(data)
        return value == "true"


class EnumField(serializers.ChoiceField):
    def __init__(self, *, values, label, required=True, **kwargs):
        self.values = tuple(values)
        self.enum_label = label
        super().__init__(
            choices=self.values,
            required=required,
            error_messages={"invalid_choice": f"{label} must be one of: {', '.join(self.values)}"},
            **kwargs,
        )

    def to_internal_value(self, data):
        if isinstance(data, str):
            data = data.strip()
        return super().to_internal_value(data)


class DateQueryField(serializers.Field):
    default_error_messages = {"invalid": "Use YYYY-MM-DD"}

    def to_internal_value(self, value):
        if not isinstance(value, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
            self.fail("invalid")
        try:
            return date.fromisoformat(value)
        except ValueError:
            self.fail("invalid")

    def to_representation(self, value):
        return value.isoformat() if value else None


class UpdateFieldsSerializer(serializers.Serializer):
    """Matches Zod update schemas that reject an empty recognized body."""

    def validate(self, attrs):
        if not attrs:
            raise serializers.ValidationError("Provide at least one field to update")
        return attrs


class PagingQuerySerializer(serializers.Serializer):
    page = serializers.IntegerField(min_value=1, max_value=2147483647, required=False)
    limit = serializers.IntegerField(min_value=1, max_value=100, required=False)
    sortBy = serializers.CharField(max_length=30, trim_whitespace=True, required=False, source="sort_by")
    sortDir = serializers.ChoiceField(choices=("asc", "desc"), required=False, source="sort_dir")
