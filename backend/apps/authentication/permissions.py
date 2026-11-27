from rest_framework.permissions import BasePermission


class IsAdminRole(BasePermission):
    message = "You do not have permission to access this resource"
    code = "INSUFFICIENT_ROLE"

    def has_permission(self, request, view):
        return bool(getattr(request.user, "role", {}).get("name", "").lower() == "admin")
