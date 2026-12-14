import os
from unittest.mock import patch

import bcrypt
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from apps.authentication.services import _refresh_token, _token
from apps.common.models import Attendance, Client, Content, Department, Project, Role, Task, User


class SecurityHardeningTests(TestCase):
    def setUp(self):
        now = timezone.now()
        self.today = timezone.localdate()
        self.pw = "StrongPass#2026"
        hashed = bcrypt.hashpw(self.pw.encode(), bcrypt.gensalt(rounds=4)).decode()

        self.admin_role, _ = Role.objects.get_or_create(name="admin", defaults={"created_at": now, "updated_at": now})
        self.mgr_role, _ = Role.objects.get_or_create(name="department_manager", defaults={"created_at": now, "updated_at": now})
        self.emp_role, _ = Role.objects.get_or_create(name="employee", defaults={"created_at": now, "updated_at": now})

        self.smm, _ = Department.objects.get_or_create(name="SMM", defaults={"created_at": now, "updated_at": now})
        self.seo, _ = Department.objects.get_or_create(name="SEO", defaults={"created_at": now, "updated_at": now})
        self.video, _ = Department.objects.get_or_create(name="Video Editing", defaults={"created_at": now, "updated_at": now})

        self.admin = User.objects.create(
            name="Admin", username="sh-admin", email="sh-admin@example.test",
            password_hash=hashed, role=self.admin_role, status="active",
            registration_status="approved", created_at=now, updated_at=now,
        )
        self.smm_mgr = User.objects.create(
            name="SMM Mgr", username="sh-mgr", email="sh-mgr@example.test",
            password_hash=hashed, role=self.mgr_role, department=self.smm, status="active",
            registration_status="approved", created_at=now, updated_at=now,
        )
        self.smm_emp = User.objects.create(
            name="SMM Emp", username="sh-smm", email="sh-smm@example.test",
            password_hash=hashed, role=self.emp_role, department=self.smm, status="active",
            registration_status="approved", created_at=now, updated_at=now,
        )
        self.seo_emp = User.objects.create(
            name="SEO Emp", username="sh-seo", email="sh-seo@example.test",
            password_hash=hashed, role=self.emp_role, department=self.seo, status="active",
            registration_status="approved", created_at=now, updated_at=now,
        )
        self.client_row = Client.objects.create(name="=CMD|'/C calc'!A0", client_code="CL777", status="active", created_at=now, updated_at=now)
        self.api = APIClient()

    def _auth(self, user):
        now = timezone.now()
        sess = Attendance.objects.create(user=user, login_at=now, session_status="open", work_date=self.today, created_at=now, updated_at=now)
        profile = {"id": user.id, "username": user.username, "role": {"name": user.role.name}}
        return _token(profile, sess.id), _refresh_token(profile, sess.id), sess

    def test_refresh_token_rotation_and_reuse_detection_revokes_session(self):
        env = {"JWT_SECRET": "test-signing-secret-long-enough-for-crm-auth", "JWT_EXPIRES_IN": "8h"}
        with patch.dict(os.environ, env):
            _, refresh_1, sess = self._auth(self.smm_emp)
            res1 = self.api.post("/api/auth/refresh", {"refreshToken": refresh_1}, format="json")
            self.assertEqual(res1.status_code, 200)
            self.assertTrue(res1.data["data"]["refreshToken"])
            self.assertNotEqual(res1.data["data"]["refreshToken"], refresh_1)

            # Reuse of already-rotated refresh token must revoke the open session
            res2 = self.api.post("/api/auth/refresh", {"refreshToken": refresh_1}, format="json")
            self.assertEqual(res2.status_code, 401)
            sess.refresh_from_db()
            self.assertEqual(sess.session_status, "closed")

    def test_unapproved_active_user_cannot_authenticate_or_refresh(self):
        now = timezone.now()
        unapproved = User.objects.create(
            name="Unapproved", username="sh-unapproved", email="sh-unapproved@example.test",
            password_hash="x", role=self.emp_role, department=self.smm,
            status="active", registration_status="pending", created_at=now, updated_at=now,
        )
        env = {"JWT_SECRET": "test-signing-secret-long-enough-for-crm-auth"}
        with patch.dict(os.environ, env):
            access, refresh, _ = self._auth(unapproved)
            self.api.credentials(HTTP_AUTHORIZATION=f"Bearer {access}")
            self.assertEqual(self.api.get("/api/auth/me").status_code, 403)
            self.assertEqual(self.api.post("/api/auth/refresh", {"refreshToken": refresh}, format="json").status_code, 403)

    def test_deactivating_user_closes_open_sessions_safely_on_sqlite(self):
        env = {"JWT_SECRET": "test-signing-secret-long-enough-for-crm-auth"}
        with patch.dict(os.environ, env):
            admin_token, _, _ = self._auth(self.admin)
            emp_token, _, sess = self._auth(self.seo_emp)
            self.api.credentials(HTTP_AUTHORIZATION=f"Bearer {admin_token}")
            res = self.api.patch(f"/api/users/{self.seo_emp.id}/status", {"status": "inactive"}, format="json")
            self.assertEqual(res.status_code, 200, res.data)
            sess.refresh_from_db()
            self.assertEqual(sess.session_status, "closed")

            self.api.credentials(HTTP_AUTHORIZATION=f"Bearer {emp_token}")
            self.assertEqual(self.api.get("/api/auth/me").status_code, 403)

    def test_smm_cannot_reassign_or_move_tasks_or_detach_projects_outside_scope(self):
        now = timezone.now()
        task = Task.objects.create(
            title="SMM Task", department=self.smm, assignee=self.smm_emp,
            created_by=self.smm_emp, created_at=now, updated_at=now,
        )
        project = Project.objects.create(
            name="SMM Project", client=self.client_row, department=self.smm,
            created_by=self.smm_emp, created_at=now, updated_at=now,
        )
        env = {"JWT_SECRET": "test-signing-secret-long-enough-for-crm-auth"}
        with patch.dict(os.environ, env):
            smm_token, _, _ = self._auth(self.smm_emp)
            self.api.credentials(HTTP_AUTHORIZATION=f"Bearer {smm_token}")

            self.assertEqual(self.api.patch(f"/api/tasks/{task.id}/assign", {"assigneeId": self.seo_emp.id}, format="json").status_code, 403)
            self.assertEqual(self.api.put(f"/api/tasks/{task.id}", {"departmentId": self.seo.id}, format="json").status_code, 403)
            self.assertEqual(self.api.put(f"/api/tasks/{task.id}", {"assigneeId": self.seo_emp.id}, format="json").status_code, 403)

            self.assertEqual(self.api.post("/api/projects", {"name": "Detached Project", "clientId": self.client_row.id}, format="json").status_code, 403)
            self.assertEqual(self.api.put(f"/api/projects/{project.id}", {"departmentId": None}, format="json").status_code, 403)

    def test_content_xss_links_and_apps_script_secret_injection_blocked(self):
        env = {"JWT_SECRET": "test-signing-secret-long-enough-for-crm-auth"}
        with patch.dict(os.environ, env):
            admin_token, _, _ = self._auth(self.admin)
            self.api.credentials(HTTP_AUTHORIZATION=f"Bearer {admin_token}")

            # Reject javascript: URI on Content creation
            xss_res = self.api.post("/api/content", {
                "contentDate": self.today.isoformat(),
                "clientId": self.client_row.id,
                "department": "SMM",
                "platform": "Instagram",
                "topic": "XSS Probe",
                "assetLink": "javascript:alert(1)",
            }, format="json")
            self.assertEqual(xss_res.status_code, 400)

            # Create valid content and verify ApprovalSubmissionSerializer stores submissionLink
            valid_res = self.api.post("/api/content", {
                "contentDate": self.today.isoformat(),
                "clientId": self.client_row.id,
                "department": "SMM",
                "platform": "Instagram",
                "topic": "Clean Reel",
                "assetLink": "https://drive.google.com/file/d/ok",
            }, format="json")
            self.assertEqual(valid_res.status_code, 201)
            sid = valid_res.data["data"]["item"]["id"]

            app_res = self.api.post(f"/api/content/{sid}/approvals/submit", {
                "submissionLink": "https://drive.google.com/file/d/draft",
                "channel": "whatsapp",
            }, format="json")
            self.assertEqual(app_res.status_code, 201)
            self.assertEqual(app_res.data["data"]["approval"]["submissionLink"], "https://drive.google.com/file/d/draft")

            # Workspace secret/action injection stripped when forwarding to Apps Script
            with override_settings(GOOGLE_APPS_SCRIPT_URL="https://script.google.com/macros/s/fake/exec", GOOGLE_APPS_SCRIPT_SECRET="real-secret"):
                with patch("apps.content.views.call_apps_script", return_value={"version": 2}) as mocked:
                    ws_res = self.api.post("/api/content/workspace/actions/workspaceAddRow", {
                        "department": "SMM",
                        "expectedVersion": 1,
                        "secret": "hijacked",
                        "action": "workspaceSave",
                        "row": {"id": "r1", "cells": {}},
                    }, format="json")
                    self.assertEqual(ws_res.status_code, 200)
                    called_kwargs = mocked.call_args.kwargs
                    self.assertNotIn("secret", called_kwargs)
                    self.assertNotIn("action", called_kwargs)

    def test_csv_export_neutralizes_formula_injection_and_department_report_handles_omitted_month(self):
        now = timezone.now()
        Task.objects.create(
            title="=2+2", client=self.client_row, department=self.smm,
            assignee=self.smm_emp, created_by=self.admin, created_at=now, updated_at=now,
        )
        env = {"JWT_SECRET": "test-signing-secret-long-enough-for-crm-auth"}
        with patch.dict(os.environ, env):
            admin_token, _, _ = self._auth(self.admin)
            self.api.credentials(HTTP_AUTHORIZATION=f"Bearer {admin_token}")

            csv_res = self.api.get(f"/api/reports/client/export?clientId={self.client_row.id}&format=csv")
            self.assertEqual(csv_res.status_code, 200)
            body = csv_res.content.decode("utf-8")
            self.assertIn("'=CMD|'/C calc'!A0", body)
            self.assertIn("'=2+2", body)

            dept_res = self.api.get(f"/api/reports/department?departmentId={self.smm.id}")
            self.assertEqual(dept_res.status_code, 200)
            self.assertIn("month", dept_res.data["data"]["period"])
