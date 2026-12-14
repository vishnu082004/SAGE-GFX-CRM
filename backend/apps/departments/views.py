from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .serializers import DepartmentCreateSerializer, DepartmentListQuerySerializer, DepartmentUpdateSerializer
from .services import create_department, get_department, list_departments, serialize_department, update_department


def _ok(data, message, code=status.HTTP_200_OK):
    return Response({"success": True, "message": message, "data": data}, status=code)


def _admin(request):
    if request.user.role.get("name", "").lower() != "admin":
        raise PermissionDenied("You do not have permission to access this resource")


@api_view(["GET", "POST"])
@permission_classes([IsAuthenticated])
def departments(request):
    if request.method == "POST":
        _admin(request)
        serializer = DepartmentCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        row = create_department(serializer.validated_data, request.user)
        return _ok({"department": serialize_department(row)}, "Department created", status.HTTP_201_CREATED)
    query = DepartmentListQuerySerializer(data=request.query_params)
    query.is_valid(raise_exception=True)
    rows = list_departments(query.validated_data.get("search"))
    return _ok({
        "departments": [
            serialize_department(row, getattr(row, "_dept_stats", None), getattr(row, "_dept_managers", None))
            for row in rows
        ]
    }, "Departments")


@api_view(["GET", "PUT"])
@permission_classes([IsAuthenticated])
def department_detail(request, department_id):
    if request.method == "GET":
        row = get_department(department_id)
        return _ok({"department": serialize_department(row, getattr(row, "_dept_stats", None), getattr(row, "_dept_managers", None))}, "Department")
    _admin(request)
    serializer = DepartmentUpdateSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    row = update_department(department_id, serializer.validated_data, request.user)
    return _ok({"department": serialize_department(row, getattr(row, "_dept_stats", None), getattr(row, "_dept_managers", None))}, "Department updated")
