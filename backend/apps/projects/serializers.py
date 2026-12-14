from rest_framework import serializers

from apps.common.serializers import EnumField, NullableIdField, OptionalDateField, OptionalTextField, PagingQuerySerializer, PositiveIdField, UpdateFieldsSerializer

PROJECT_STATUSES = (
    "not_started", "in_progress", "pending_approval", "revision_required",
    "completed", "on_hold", "cancelled",
)
PRIORITIES = ("low", "medium", "high", "urgent")


class ProjectNameField(serializers.CharField):
    default_error_messages = {"min_length": "Project name must be at least 2 characters", "max_length": "Project name must be at most 150 characters"}

    def __init__(self, **kwargs):
        super().__init__(min_length=2, max_length=150, trim_whitespace=True, **kwargs)


class MemberIdsField(serializers.ListField):
    default_error_messages = {"not_a_list": "memberIds must be an array", "max_length": "A project can have at most 100 members"}

    def __init__(self, **kwargs):
        super().__init__(child=PositiveIdField(), max_length=100, **kwargs)


class ProjectCreateSerializer(serializers.Serializer):
    name = ProjectNameField()
    clientId = PositiveIdField(label="Client", source="client_id")
    projectCode = OptionalTextField(max_length=20, label="Project code", source="project_code")
    departmentId = NullableIdField(source="department_id")
    projectManagerId = NullableIdField(source="project_manager_id")
    startDate = OptionalDateField(label="Start date", source="start_date")
    endDate = OptionalDateField(label="End date", source="end_date")
    priority = EnumField(values=PRIORITIES, label="Priority", required=False)
    status = EnumField(values=PROJECT_STATUSES, label="Status", required=False)
    description = OptionalTextField(max_length=10000, label="Description")
    notes = OptionalTextField(max_length=10000, label="Notes")
    memberIds = MemberIdsField(required=False, source="member_ids")


class ProjectUpdateSerializer(UpdateFieldsSerializer):
    name = ProjectNameField(required=False)
    clientId = PositiveIdField(label="Client", required=False, source="client_id")
    projectCode = OptionalTextField(max_length=20, label="Project code", source="project_code")
    departmentId = NullableIdField(source="department_id")
    projectManagerId = NullableIdField(source="project_manager_id")
    startDate = OptionalDateField(label="Start date", source="start_date")
    endDate = OptionalDateField(label="End date", source="end_date")
    priority = EnumField(values=PRIORITIES, label="Priority", required=False)
    status = EnumField(values=PROJECT_STATUSES, label="Status", required=False)
    description = OptionalTextField(max_length=10000, label="Description")
    notes = OptionalTextField(max_length=10000, label="Notes")
    memberIds = MemberIdsField(required=False, source="member_ids")


class ProjectMembersSerializer(serializers.Serializer):
    memberIds = MemberIdsField(source="member_ids")


class ProjectListQuerySerializer(PagingQuerySerializer):
    search = serializers.CharField(max_length=100, trim_whitespace=True, required=False)
    status = EnumField(values=PROJECT_STATUSES, label="Status", required=False)
    priority = EnumField(values=PRIORITIES, label="Priority", required=False)
    clientId = PositiveIdField(required=False, source="client_id")
    departmentId = PositiveIdField(required=False, source="department_id")
    memberId = PositiveIdField(required=False, source="member_id")
    overdue = EnumField(values=("true", "false"), label="Overdue", required=False)

    def validate_overdue(self, value):
        return value == "true"


class ProjectOptionsQuerySerializer(serializers.Serializer):
    clientId = PositiveIdField(required=False, source="client_id")


class MilestoneSerializer(serializers.Serializer):
    title = serializers.CharField(max_length=150, trim_whitespace=True)
    dueDate = OptionalDateField(label="Due date", source="due_date")
    notes = OptionalTextField(max_length=10000, label="Notes")
    status = EnumField(values=("pending", "completed"), label="Status", required=False)
