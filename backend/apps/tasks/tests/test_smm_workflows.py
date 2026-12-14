from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from apps.authentication.services import _token
from apps.common.models import Attendance, Client, Department, Role, Task, User


class SmmWorkflowEndpointTests(TestCase):
    def setUp(self):
        now = timezone.now()
        today = timezone.localdate()
        self.smm, _ = Department.objects.get_or_create(name="SMM", defaults={"created_at": now, "updated_at": now})
        self.video, _ = Department.objects.get_or_create(name="Video Editing", defaults={"created_at": now, "updated_at": now})
        self.seo, _ = Department.objects.get_or_create(name="SEO", defaults={"created_at": now, "updated_at": now})
        employee_role, _ = Role.objects.get_or_create(name="employee", defaults={"created_at": now, "updated_at": now})
        self.smm_user = User.objects.create(
            name="Maya SMM", username="maya-smm", email="maya-smm@example.test",
            password_hash="x", role=employee_role, department=self.smm,
            designation="Lead · Social Media", status="active", registration_status="approved",
            created_at=now, updated_at=now,
        )
        self.editor = User.objects.create(
            name="Rohan Editor", username="rohan-editor", email="rohan-editor@example.test",
            password_hash="x", role=employee_role, department=self.video,
            designation="Senior Video Editor", status="active", registration_status="approved",
            created_at=now, updated_at=now,
        )
        self.seo_user = User.objects.create(
            name="Seo User", username="seo-user", email="seo-user@example.test",
            password_hash="x", role=employee_role, department=self.seo,
            status="active", registration_status="approved", created_at=now, updated_at=now,
        )
        self.client_row = Client.objects.create(name="GlowCo Skincare", status="active", created_at=now, updated_at=now)
        Task.objects.create(
            title="Existing Reel", department=self.video, assignee=self.editor,
            created_by=self.smm_user, status="in_progress", created_at=now, updated_at=now,
        )
        smm_sess = Attendance.objects.create(user=self.smm_user, login_at=now, session_status="open", work_date=today, created_at=now, updated_at=now)
        seo_sess = Attendance.objects.create(user=self.seo_user, login_at=now, session_status="open", work_date=today, created_at=now, updated_at=now)

        self.smm_client = APIClient()
        self.smm_client.credentials(
            HTTP_AUTHORIZATION=f"Bearer {_token({'id': self.smm_user.id, 'username': self.smm_user.username, 'role': {'name': 'employee'}}, smm_sess.id)}"
        )
        self.seo_client = APIClient()
        self.seo_client.credentials(
            HTTP_AUTHORIZATION=f"Bearer {_token({'id': self.seo_user.id, 'username': self.seo_user.username, 'role': {'name': 'employee'}}, seo_sess.id)}"
        )

    def test_smm_employee_can_fetch_user_options_with_active_task_counts(self):
        res = self.smm_client.get("/api/users/options")
        self.assertEqual(res.status_code, 200, res.content)
        users = res.json()["data"]["users"]
        editor = next(u for u in users if u["id"] == self.editor.id)
        self.assertEqual(editor["activeTaskCount"], 1)

    def test_smm_employee_can_create_editor_and_smm_tasks(self):
        res = self.smm_client.post("/api/tasks", {
            "title": "Holiday Serum Launch Reel",
            "clientId": self.client_row.id,
            "departmentId": self.video.id,
            "assigneeId": self.editor.id,
            "priority": "high",
            "status": "to_do",
        }, format="json")
        self.assertEqual(res.status_code, 201, res.content)
        self.assertEqual(res.json()["data"]["task"]["department"]["id"], self.video.id)

        draft = self.smm_client.post("/api/tasks", {
            "title": "Monthly Caption Draft",
            "departmentId": self.smm.id,
            "assigneeId": self.smm_user.id,
            "status": "waiting",
        }, format="json")
        self.assertEqual(draft.status_code, 201, draft.content)
        self.assertEqual(draft.json()["data"]["task"]["status"], "waiting")

    def test_smm_employee_cannot_create_task_in_unrelated_department(self):
        res = self.smm_client.post("/api/tasks", {
            "title": "SEO Backlink Task",
            "departmentId": self.seo.id,
            "assigneeId": self.seo_user.id,
        }, format="json")
        self.assertEqual(res.status_code, 403)

    def test_non_smm_employee_cannot_create_task_or_project(self):
        self.assertEqual(
            self.seo_client.post("/api/tasks", {"title": "Blocked", "departmentId": self.seo.id}, format="json").status_code,
            403,
        )
        self.assertEqual(
            self.seo_client.post("/api/projects", {"name": "Blocked Project", "clientId": self.client_row.id}, format="json").status_code,
            403,
        )

    def test_smm_employee_can_create_smm_project_only_for_smm_department(self):
        ok = self.smm_client.post("/api/projects", {
            "name": "Christmas Campaign",
            "clientId": self.client_row.id,
            "departmentId": self.smm.id,
            "priority": "urgent",
            "memberIds": [self.smm_user.id],
        }, format="json")
        self.assertEqual(ok.status_code, 201, ok.content)

        blocked = self.smm_client.post("/api/projects", {
            "name": "SEO Project",
            "clientId": self.client_row.id,
            "departmentId": self.seo.id,
        }, format="json")
        self.assertEqual(blocked.status_code, 403)
