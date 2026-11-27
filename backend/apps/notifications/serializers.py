from rest_framework import serializers

from apps.common.serializers import PagingQuerySerializer

NOTIFICATION_TYPES = ("new_task", "task_assigned", "reassignment", "deadline_approaching", "overdue", "approval_update", "revision_request", "production_task", "task_completed")


class NotificationQuerySerializer(PagingQuerySerializer):
    status = serializers.ChoiceField(choices=("all", "unread", "read"), required=False)
    type = serializers.ChoiceField(choices=NOTIFICATION_TYPES, required=False)
