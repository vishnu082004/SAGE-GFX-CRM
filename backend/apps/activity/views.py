from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .serializers import ActivityQuerySerializer
from .services import get_by_id, options, search


def _admin(request):
    if request.user.role.get("name", "").lower() != "admin":
        raise PermissionDenied("You do not have permission to access this resource")


def _ok(data, message):
    return Response({"success": True, "message": message, "data": data})


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def activity_options(request):
    _admin(request)
    return _ok(options(), "Activity log options")


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def activity_list(request):
    _admin(request)
    params = request.query_params.copy()
    if "from" in params:
        params["fromDate"] = params.get("from")
    if "to" in params:
        params["toDate"] = params.get("to")
    serializer = ActivityQuerySerializer(data=params)
    serializer.is_valid(raise_exception=True)
    values = dict(serializer.validated_data)
    if values.get("system") == "true":
        values["system"] = True
    return _ok(search(values), "Activity logs")


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def activity_detail(request, log_id):
    _admin(request)
    return _ok({"log": get_by_id(log_id)}, "Activity log entry")
