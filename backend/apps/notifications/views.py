from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .serializers import NotificationQuerySerializer
from .services import list_notifications, mark_all_read, set_read, unread_count


def _ok(data, message):
    return Response({"success": True, "message": message, "data": data})


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def notifications(request):
    serializer = NotificationQuerySerializer(data=request.query_params)
    serializer.is_valid(raise_exception=True)
    return _ok(list_notifications(request.user, serializer.validated_data), "Notifications")


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def unread(request):
    return _ok({"unreadCount": unread_count(request.user)}, "Unread count")


@api_view(["PATCH"])
@permission_classes([IsAuthenticated])
def read_all(request):
    return _ok(mark_all_read(request.user), "All notifications marked as read")


@api_view(["PATCH"])
@permission_classes([IsAuthenticated])
def read_one(request, notification_id):
    return _ok(set_read(request.user, notification_id, True), "Marked as read")


@api_view(["PATCH"])
@permission_classes([IsAuthenticated])
def unread_one(request, notification_id):
    return _ok(set_read(request.user, notification_id, False), "Marked as unread")
