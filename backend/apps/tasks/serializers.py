from datetime import time
import re

from rest_framework import serializers

from apps.common.serializers import BoolQueryField, DateQueryField, EnumField, NullableIdField, OptionalDateField, OptionalTextField, PagingQuerySerializer, PositiveIdField, UpdateFieldsSerializer

TASK_STATUSES = (
    "to_do", "in_progress", "waiting", "pending_approval",
    "revision_required", "completed", "cancelled",
)
PRIORITIES = ("low", "medium", "high", "urgent")


class TaskTitleField(serializers.CharField):
    default_error_messages = {"min_length": "Task title must be at least 2 characters", "max_length": "Task title must be at most 200 characters"}

    def __init__(self, **kwargs):
        super().__init__(min_length=2, max_length=200, trim_whitespace=True, **kwargs)


class DueTimeField(serializers.Field):
    default_error_messages = {"invalid": "Due time must be HH:MM"}

    def __init__(self, **kwargs):
        super().__init__(required=False, allow_null=True, **kwargs)

    def to_internal_value(self, value):
        if value is None or value == "":
            return None
        if not isinstance(value, str) or not re.fullmatch(r"(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?", value.strip()):
            self.fail("invalid")
        parts = value.strip().split(":")
        return time(int(parts[0]), int(parts[1]), int(parts[2]) if len(parts) == 3 else 0)

    def to_representation(self, value):
        return value.strftime("%H:%M") if value else None


class TaskCreateSerializer(serializers.Serializer):
    title = TaskTitleField()
    taskCode = OptionalTextField(max_length=20, label="Task code", source="task_code")
    description = OptionalTextField(max_length=10000, label="Description")
    notes = OptionalTextField(max_length=10000, label="Notes")
    clientId = NullableIdField(source="client_id")
    projectId = NullableIdField(source="project_id")
    departmentId = NullableIdField(source="department_id")
    assigneeId = NullableIdField(source="assignee_id")
    contentId = NullableIdField(source="content_id")
    startDate = OptionalDateField(label="Start date", source="start_date")
    dueDate = OptionalDateField(label="Due date", source="due_date")
    dueTime = DueTimeField(source="due_time")
    priority = EnumField(values=PRIORITIES, label="Priority", required=False)
    status = EnumField(values=TASK_STATUSES, label="Status", required=False)


class TaskUpdateSerializer(UpdateFieldsSerializer):
    title = TaskTitleField(required=False)
    taskCode = OptionalTextField(max_length=20, label="Task code", source="task_code")
    description = OptionalTextField(max_length=10000, label="Description")
    notes = OptionalTextField(max_length=10000, label="Notes")
    clientId = NullableIdField(source="client_id")
    projectId = NullableIdField(source="project_id")
    departmentId = NullableIdField(source="department_id")
    assigneeId = NullableIdField(source="assignee_id")
    contentId = NullableIdField(source="content_id")
    startDate = OptionalDateField(label="Start date", source="start_date")
    dueDate = OptionalDateField(label="Due date", source="due_date")
    dueTime = DueTimeField(source="due_time")
    priority = EnumField(values=PRIORITIES, label="Priority", required=False)
    status = EnumField(values=TASK_STATUSES, label="Status", required=False)


class TaskStatusSerializer(serializers.Serializer):
    status = EnumField(values=TASK_STATUSES, label="Status")


class TaskPrioritySerializer(serializers.Serializer):
    priority = EnumField(values=PRIORITIES, label="Priority")


class TaskAssignSerializer(serializers.Serializer):
    assigneeId = NullableIdField(source="assignee_id")


class TaskCommentSerializer(serializers.Serializer):
    comment = serializers.CharField(min_length=1, max_length=5000, trim_whitespace=True, error_messages={
        "required": "Comment is required",
        "blank": "Comment cannot be empty",
        "min_length": "Comment cannot be empty",
        "max_length": "Comment must be at most 5000 characters",
    })


class TaskListQuerySerializer(PagingQuerySerializer):
    search = serializers.CharField(max_length=100, trim_whitespace=True, required=False)
    status = EnumField(values=TASK_STATUSES, label="Status", required=False)
    priority = EnumField(values=PRIORITIES, label="Priority", required=False)
    clientId = PositiveIdField(required=False, source="client_id")
    projectId = PositiveIdField(required=False, source="project_id")
    departmentId = PositiveIdField(required=False, source="department_id")
    assigneeId = serializers.CharField(required=False, trim_whitespace=True)
    mine = BoolQueryField(required=False)
    overdue = BoolQueryField(required=False)
    dueFrom = DateQueryField(required=False, source="due_from")
    dueTo = DateQueryField(required=False, source="due_to")

    def validate_assigneeId(self, value):
        if value == "none":
            return None
        try:
            parsed = int(value)
        except (TypeError, ValueError):
            raise serializers.ValidationError("A valid assignee id or 'none' is required")
        if parsed < 1 or parsed > 2147483647:
            raise serializers.ValidationError("Invalid id")
        return parsed


class DailyChecklistItemWriteSerializer(serializers.Serializer):
    activityKey = serializers.CharField(max_length=40, source="activity_key")
    itemKey = serializers.CharField(max_length=40, source="item_key")
    isCompleted = serializers.BooleanField(source="is_completed")


class DailyChecklistWriteSerializer(serializers.Serializer):
    date = serializers.DateField()
    items = DailyChecklistItemWriteSerializer(many=True, allow_empty=False)
