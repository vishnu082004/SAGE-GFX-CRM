from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from apps.authentication.services import _token
from apps.common.models import Attendance, Client, Department, Role, Task, User


class ReportsModuleTests(TestCase):
    def setUp(self):
        now = timezone.now()
        self.admin_role = Role.objects.create(name="admin", created_at=now, updated_at=now)
        self.emp_role = Role.objects.create(name="employee", created_at=now, updated_at=now)
        self.dept = Department.objects.create(name="SEO", created_at=now, updated_at=now)
        self.admin = User.objects.create(
            name="Admin", username="rep-admin", email="rep-admin@example.test",
            password_hash="x", role=self.admin_role, status="active", created_at=now, updated_at=now,
        )
        self.emp = User.objects.create(
            name="Worker", username="rep-emp", email="rep-emp@example.test",
            password_hash="x", role=self.emp_role, department=self.dept, status="active", created_at=now, updated_at=now,
        )
        self.client_row = Client.objects.create(name="Report Client", status="active", created_at=now, updated_at=now)
        Task.objects.create(
            title="Monthly SEO Audit", client=self.client_row, department=self.dept, assignee=self.emp,
            created_by=self.admin, due_date=now.date(), status="completed", completed_at=now, created_at=now, updated_at=now,
        )
        admin_session = Attendance.objects.create(
            user=self.admin, login_at=now, session_status="open", work_date=now.date(), created_at=now, updated_at=now,
        )
        emp_session = Attendance.objects.create(
            user=self.emp, login_at=now, session_status="open", work_date=now.date(), created_at=now, updated_at=now,
        )
        self.admin_token = _token({"id": self.admin.id, "username": self.admin.username, "role": {"name": "admin"}}, admin_session.id)
        self.emp_token = _token({"id": self.emp.id, "username": self.emp.username, "role": {"name": "employee"}}, emp_session.id)
        self.api = APIClient()

    def test_my_performance_defaults_month_and_returns_score(self):
        self.api.credentials(HTTP_AUTHORIZATION=f"Bearer {self.emp_token}")
        res = self.api.get("/api/reports/my-performance")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["data"]["employee"]["completed"], 1)
        self.assertEqual(res.data["data"]["employee"]["score"], 100)

    def test_admin_department_report_and_csv_export(self):
        month = timezone.localdate().strftime("%Y-%m")
        self.api.credentials(HTTP_AUTHORIZATION=f"Bearer {self.admin_token}")
        res = self.api.get(f"/api/reports/department?departmentId={self.dept.id}&month={month}")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["data"]["summary"]["tasks"]["completed"], 1)

        csv_res = self.api.get(f"/api/reports/department/export?departmentId={self.dept.id}&month={month}&format=csv")
        self.assertEqual(csv_res.status_code, 200)
        self.assertIn("text/csv", csv_res["Content-Type"])
