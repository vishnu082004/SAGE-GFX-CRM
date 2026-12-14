from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from apps.authentication.services import _token
from apps.common.models import Attendance, Client, Department, Project, ProjectMember, Role, Task, User


class ClientOverviewAndScopeTests(TestCase):
    def setUp(self):
        now = timezone.now()
        self.admin_role = Role.objects.create(name="admin", created_at=now, updated_at=now)
        self.emp_role = Role.objects.create(name="employee", created_at=now, updated_at=now)
        self.dept = Department.objects.create(name="Web Development", created_at=now, updated_at=now)
        self.admin = User.objects.create(
            name="Admin", username="ov-admin", email="ov-admin@example.test",
            password_hash="x", role=self.admin_role, status="active", created_at=now, updated_at=now,
        )
        self.member = User.objects.create(
            name="Dev", username="ov-dev", email="ov-dev@example.test",
            password_hash="x", role=self.emp_role, department=self.dept, status="active", created_at=now, updated_at=now,
        )
        self.client_row = Client.objects.create(name="Overview Client", status="active", created_at=now, updated_at=now)
        self.project = Project.objects.create(
            client=self.client_row, name="Site Revamp", department=self.dept, created_by=self.admin, created_at=now, updated_at=now,
        )
        ProjectMember.objects.create(project=self.project, user=self.member, assigned_at=now)
        Task.objects.create(
            title="Build Header", client=self.client_row, project=self.project, department=self.dept,
            assignee=self.member, created_by=self.admin, created_at=now, updated_at=now,
        )
        admin_sess = Attendance.objects.create(user=self.admin, login_at=now, session_status="open", work_date=now.date(), created_at=now, updated_at=now)
        emp_sess = Attendance.objects.create(user=self.member, login_at=now, session_status="open", work_date=now.date(), created_at=now, updated_at=now)
        self.admin_token = _token({"id": self.admin.id, "username": self.admin.username, "role": {"name": "admin"}}, admin_sess.id)
        self.emp_token = _token({"id": self.member.id, "username": self.member.username, "role": {"name": "employee"}}, emp_sess.id)
        self.api = APIClient()

    def test_client_overview_works_for_admin_and_project_member(self):
        self.api.credentials(HTTP_AUTHORIZATION=f"Bearer {self.admin_token}")
        admin_res = self.api.get(f"/api/clients/{self.client_row.id}/overview")
        self.assertEqual(admin_res.status_code, 200)
        self.assertEqual(admin_res.data["data"]["summary"]["projectCount"], 1)
        self.assertEqual(admin_res.data["data"]["projects"][0]["memberCount"], 1)

        self.api.credentials(HTTP_AUTHORIZATION=f"Bearer {self.emp_token}")
        emp_list = self.api.get("/api/clients")
        self.assertEqual(emp_list.status_code, 200)
        self.assertEqual(len(emp_list.data["data"]["clients"]), 1)

        emp_res = self.api.get(f"/api/clients/{self.client_row.id}/overview")
        self.assertEqual(emp_res.status_code, 200)
        self.assertEqual(emp_res.data["data"]["projects"][0]["memberCount"], 1)
