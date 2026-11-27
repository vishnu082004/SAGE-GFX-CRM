"""Compatibility aliases for legacy auth model imports.

The canonical unmanaged table mappings live in ``apps.common.models`` so the
CRM has exactly one Django model for each legacy table.
"""
from apps.common.models import (
    ActivityLog,
    Attendance as AttendanceSession,
    Department,
    Role,
    User as CrmUser,
)

__all__ = ["ActivityLog", "AttendanceSession", "CrmUser", "Department", "Role"]
