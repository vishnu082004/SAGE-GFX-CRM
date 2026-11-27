import re
from datetime import date

from rest_framework import serializers


class MonthField(serializers.RegexField):
    def __init__(self, **kwargs):
        super().__init__(r"^\d{4}-(0[1-9]|1[0-2])$", **kwargs)


class DateKeyField(serializers.Field):
    def to_internal_value(self, value):
        if not isinstance(value, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
            raise serializers.ValidationError("Dates must be YYYY-MM-DD")
        try:
            return date.fromisoformat(value)
        except ValueError as exc:
            raise serializers.ValidationError("Invalid date") from exc

    def to_representation(self, value):
        return value.isoformat() if value else None


class AttendanceMonthQuerySerializer(serializers.Serializer):
    month = MonthField(required=False)


class DailyQuerySerializer(serializers.Serializer):
    date = DateKeyField(required=False)
    departmentId = serializers.IntegerField(min_value=1, required=False, source="department_id")


class MonthlyQuerySerializer(serializers.Serializer):
    month = MonthField(required=False)
    departmentId = serializers.IntegerField(min_value=1, required=False, source="department_id")


class SessionQuerySerializer(serializers.Serializer):
    userId = serializers.IntegerField(min_value=1, required=False)
    status = serializers.ChoiceField(choices=("open", "closed", "auto_closed"), required=False)
    from_date = DateKeyField(required=False, source="from")
    to = DateKeyField(required=False)
    page = serializers.IntegerField(min_value=1, required=False)
    limit = serializers.IntegerField(min_value=1, max_value=100, required=False)


class SessionCorrectionSerializer(serializers.Serializer):
    logoutAt = serializers.DateTimeField()
    notes = serializers.CharField(max_length=500, trim_whitespace=True, required=False)
