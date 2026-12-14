from django.test import SimpleTestCase, TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from apps.authentication.services import _token
from apps.common.models import Attendance, Client, Department, Project, Role, Task, User
from apps.departments.serializers import DepartmentCreateSerializer


class DepartmentSerializerTests(SimpleTestCase):
    def test_supported_department_is_trimmed(self):
        serializer = DepartmentCreateSerializer(data={"name": " SMM ", "description": " "})
        self.assertTrue(serializer.is_valid(), serializer.errors)
        self.assertEqual(serializer.validated_data["name"], "SMM")
        self.assertIsNone(serializer.validated_data["description"])

    def test_unknown_department_is_rejected(self):
        serializer = DepartmentCreateSerializer(data={"name": "Sales"})
        self.assertFalse(serializer.is_valid())


class DepartmentMetricsEndpointTests(TestCase):
    def test_departments_endpoint_returns_live_member_project_and_task_counts(self):
        now = timezone.now()
        today = timezone.localdate()
        smm, _ = Department.objects.get_or_create(name="SMM", defaults={"created_at": now, "updated_at": now})
        admin_role, _ = Role.objects.get_or_create(name="admin", defaults={"created_at": now, "updated_at": now})
        mgr_role, _ = Role.objects.get_or_create(name="department_manager", defaults={"created_at": now, "updated_at": now})
        emp_role, _ = Role.objects.get_or_create(name="employee", defaults={"created_at": now, "updated_at": now})

        admin = User.objects.create(
            name="Admin", username="dept-admin", email="dept-admin@example.test",
            password_hash="x", role=admin_role, status="active", registration_status="approved",
            created_at=now, updated_at=now,
        )
        User.objects.create(
            name="SMM Lead", username="dept-lead", email="dept-lead@example.test",
            password_hash="x", role=mgr_role, department=smm, designation="Lead · Social Media",
            status="active", registration_status="approved", created_at=now, updated_at=now,
        )
        User.objects.create(
            name="Inactive Member", username="dept-inactive", email="dept-inactive@example.test",
            password_hash="x", role=emp_role, department=smm, status="inactive", registration_status="approved",
            created_at=now, updated_at=now,
        )
        client = Client.objects.create(name="Acme Brand", status="active", created_at=now, updated_at=now)
        Project.objects.create(name="Launch Campaign", client=client, department=smm, status="in_progress", created_at=now, updated_at=now)
        Task.objects.create(title="Done Task", department=smm, status="completed", created_at=now, updated_at=now)
        Task.objects.create(
            title="Overdue Task", department=smm, status="in_progress",
            due_date=today - timezone.timedelta(days=1), created_at=now, updated_at=now,
        )

        sess = Attendance.objects.create(user=admin, login_at=now, session_status="open", work_date=today, created_at=now, updated_at=now)
        api = APIClient()
        api.credentials(HTTP_AUTHORIZATION=f"Bearer {_token({'id': admin.id, 'username': admin.username, 'role': {'name': 'admin'}}, sess.id)}")

        res = api.get("/api/departments")
        self.assertEqual(res.status_code, 200)
        row = next(d for d in res.data["data"]["departments"] if d["id"] == smm.id)
        self.assertEqual(row["employeeCount"], 1)
        self.assertEqual(row["projectCount"], 1)
        self.assertEqual(row["activeProjectCount"], 1)
        self.assertEqual(row["totalTasks"], 2)
        self.assertEqual(row["completedTasks"], 1)
        self.assertEqual(row["openTasks"], 1)
        self.assertEqual(row["overdueTasks"], 1)
        self.assertEqual(row["completionRate"], 50)
        self.assertEqual(row["managers"][0]["name"], "SMM Lead")
