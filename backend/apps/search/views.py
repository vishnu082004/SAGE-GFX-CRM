from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .serializers import SearchQuerySerializer
from .services import search


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def search_view(request):
    serializer = SearchQuerySerializer(data=request.query_params)
    serializer.is_valid(raise_exception=True)
    result = search(serializer.validated_data, request.user)
    return Response({"success": True, "message": "Search results", "data": result})
