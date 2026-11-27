from rest_framework import serializers


GROUPS = ("clients", "projects", "tasks", "employees", "content", "communications")


class SearchQuerySerializer(serializers.Serializer):
    q = serializers.CharField(min_length=2, max_length=100, trim_whitespace=True)
    limit = serializers.IntegerField(min_value=1, max_value=10, required=False)
    types = serializers.CharField(required=False)

    def validate_types(self, value):
        values = [part.strip() for part in value.split(",") if part.strip()]
        invalid = [item for item in values if item not in GROUPS]
        if invalid:
            raise serializers.ValidationError(f"types must be from: {', '.join(GROUPS)}")
        return values
