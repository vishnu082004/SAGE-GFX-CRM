import re
from datetime import date

from rest_framework import serializers

from apps.common.serializers import PagingQuerySerializer
from .services import CATEGORIES


class DateField(serializers.Field):
    def to_internal_value(self, value):
        if not isinstance(value, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
            raise serializers.ValidationError("Use YYYY-MM-DD")
        try:
            return date.fromisoformat(value)
        except ValueError as exc:
            raise serializers.ValidationError("Not a real calendar date") from exc


class ActivityQuerySerializer(PagingQuerySerializer):
    userId = serializers.IntegerField(min_value=1, required=False)
    system = serializers.ChoiceField(choices=("true",), required=False)
    action = serializers.CharField(max_length=100, trim_whitespace=True, required=False)
    category = serializers.ChoiceField(choices=CATEGORIES, required=False)
    entityType = serializers.CharField(max_length=50, trim_whitespace=True, required=False)
    entityId = serializers.IntegerField(min_value=1, required=False)
    search = serializers.CharField(max_length=100, trim_whitespace=True, required=False)
    fromDate = DateField(required=False, source="from_date")
    toDate = DateField(required=False, source="to_date")
    sortDir = serializers.ChoiceField(choices=("asc", "desc"), required=False, source="sort_dir")
    limit = serializers.IntegerField(min_value=1, max_value=200, required=False)
