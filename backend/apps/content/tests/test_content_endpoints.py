from datetime import date
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from apps.authentication.services import _token
from apps.common.models import Attendance, Client, Content, ContentHistory, Department, Role, User
from apps.content.services import compute_production_deadline


class ContentEndpointsAndWorkspaceTests(TestCase):
    def setUp(self):
        now = timezone.now()
        self.admin_role = Role.objects.create(name="admin", created_at=now, updated_at=now)
        self.seo = Department.objects.create(name="SEO", created_at=now, updated_at=now)
        self.admin = User.objects.create(
            name="Admin", username="cnt-admin", email="cnt-admin@example.test",
            password_hash="x", role=self.admin_role, status="active", created_at=now, updated_at=now,
        )
        sess = Attendance.objects.create(user=self.admin, login_at=now, session_status="open", work_date=now.date(), created_at=now, updated_at=now)
        self.token = _token({"id": self.admin.id, "username": self.admin.username, "role": {"name": "admin"}}, sess.id)
        self.api = APIClient()
        self.api.credentials(HTTP_AUTHORIZATION=f"Bearer {self.token}")
        self.client_row = Client.objects.create(name="Content Client", status="active", created_at=now, updated_at=now)

    def test_production_deadline_rules_and_endpoint(self):
        # 2026-06-02 (Tuesday) - 2 days = 2026-05-31 (Sunday off day) -> 2026-05-30 (Saturday)
        res = compute_production_deadline("2026-06-02", today=date(2026, 5, 25), weekly_off_days=[0])
        self.assertEqual(res["productionDeadline"], "2026-05-30")
        self.assertTrue(res["movedForOffDay"])
        self.assertEqual(res["priority"], "medium")

        future = timezone.localdate() + timezone.timedelta(days=5)
        api_res = self.api.get(f"/api/content/production-deadline?finalDeadline={future.isoformat()}")
        self.assertEqual(api_res.status_code, 200)
        self.assertIn("productionDeadline", api_res.data["data"])

    def test_content_get_detail_and_history_recording(self):
        future = timezone.localdate() + timezone.timedelta(days=5)
        created = self.api.post("/api/content", {
            "contentDate": future.isoformat(),
            "dueDate": future.isoformat(),
            "clientId": self.client_row.id,
            "department": "SEO",
            "platform": "LinkedIn",
            "topic": "Initial Topic",
        }, format="json")
        self.assertEqual(created.status_code, 201)
        row_id = created.data["data"]["item"]["id"]

        updated = self.api.put(f"/api/content/{row_id}", {"topic": "Updated Topic"}, format="json")
        self.assertEqual(updated.status_code, 200)

        detail = self.api.get(f"/api/content/{row_id}")
        self.assertEqual(detail.status_code, 200)
        self.assertEqual(detail.data["data"]["item"]["topic"], "Updated Topic")
        self.assertGreaterEqual(ContentHistory.objects.filter(content__sheet_row_id=row_id).count(), 2)
        self.assertIsNotNone(Content.objects.get(sheet_row_id=row_id).design_deadline)

    @override_settings(GOOGLE_APPS_SCRIPT_URL="", GOOGLE_APPS_SCRIPT_SECRET="")
    def test_database_backed_department_workspace_crud_and_conflict(self):
        ws = self.api.get("/api/content/workspace/actions/workspaceGet?department=SEO")
        self.assertEqual(ws.status_code, 200)
        data = ws.data["data"]
        self.assertEqual(data["department"], "SEO")
        self.assertEqual(data["version"], 1)

        add_res = self.api.post("/api/content/workspace/actions/workspaceAddRow", {
            "department": "SEO",
            "expectedVersion": 1,
            "row": {"id": "r1", "cells": {"clientName": "Acme"}},
        }, format="json")
        self.assertEqual(add_res.status_code, 200)
        self.assertEqual(add_res.data["data"]["version"], 2)
        self.assertEqual(add_res.data["data"]["rows"][0]["cells"]["clientName"], "Acme")

        conflict = self.api.post("/api/content/workspace/actions/workspaceAddRow", {
            "department": "SEO",
            "expectedVersion": 1,
            "row": {"id": "r2", "cells": {"clientName": "Beta"}},
        }, format="json")
        self.assertEqual(conflict.status_code, 409)
