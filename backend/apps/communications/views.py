from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .serializers import CommunicationCreateSerializer, CommunicationListQuerySerializer, CommunicationUpdateSerializer
from .services import create_communication, get_communication, list_communications, update_communication


def _ok(data, message, code=status.HTTP_200_OK):
    return Response({"success": True, "message": message, "data": data}, status=code)


@api_view(["GET", "POST"])
@permission_classes([IsAuthenticated])
def communications(request):
    if request.method == "GET":
        params = request.query_params.copy()
        if "from" in params:
            params["fromDate"] = params.get("from")
        if "to" in params:
            params["toDate"] = params.get("to")
        serializer = CommunicationListQuerySerializer(data=params)
        serializer.is_valid(raise_exception=True)
        return _ok(list_communications(serializer.validated_data, request.user), "Communications")
    serializer = CommunicationCreateSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    return _ok({"communication": create_communication(serializer.validated_data, request.user)}, "Communication logged", status.HTTP_201_CREATED)


@api_view(["GET", "PUT"])
@permission_classes([IsAuthenticated])
def communication_detail(request, communication_id):
    if request.method == "GET":
        return _ok({"communication": get_communication(communication_id, request.user)}, "Communication")
    serializer = CommunicationUpdateSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    return _ok({"communication": update_communication(communication_id, serializer.validated_data, request.user)}, "Communication updated")
