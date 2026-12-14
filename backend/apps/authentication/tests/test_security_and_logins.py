import os
from unittest.mock import patch

import bcrypt
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from apps.common.models import Department, Role, User


class FourPortalAuthAndSecurityTests(TestCase):
    def setUp(self):
        now = timezone.now()
        self.pw = "StrongPass#2026"
        hashed = bcrypt.hashpw(self.pw.encode(), bcrypt.gensalt(rounds=4)).decode()

        self.admin_role, _ = Role.objects.get_or_create(name="admin", defaults={"created_at": now, "updated_at": now})
        self.mgr_role, _ = Role.objects.get_or_create(name="department_manager", defaults={"created_at": now, "updated_at": now})
        self.emp_role, _ = Role.objects.get_or_create(name="employee", defaults={"created_at": now, "updated_at": now})

        self.smm_dept, _ = Department.objects.get_or_create(name="SMM", defaults={"created_at": now, "updated_at": now})
        self.video_dept, _ = Department.objects.get_or_create(name="Video Editing", defaults={"created_at": now, "updated_at": now})

        self.superadmin = User.objects.create(
            name="Super Admin", username="sec.superadmin", email="sec.superadmin@example.test",
            password_hash=hashed, role=self.admin_role, status="active", registration_status="approved",
            created_at=now, updated_at=now,
        )
        self.dept_admin = User.objects.create(
            name="Dept Admin", username="sec.admin", email="sec.admin@example.test",
            password_hash=hashed, role=self.mgr_role, department=self.smm_dept, status="active",
            registration_status="approved", created_at=now, updated_at=now,
        )
        self.smm_emp = User.objects.create(
            name="SMM Employee", username="sec.smm", email="sec.smm@example.test",
            password_hash=hashed, role=self.emp_role, department=self.smm_dept, status="active",
            registration_status="approved", created_at=now, updated_at=now,
        )
        self.video_emp = User.objects.create(
            name="Video Editor", username="sec.video", email="sec.video@example.test",
            password_hash=hashed, role=self.emp_role, department=self.video_dept, status="active",
            registration_status="approved", created_at=now, updated_at=now,
        )
        self.api = APIClient()

    def test_each_portal_accepts_only_its_matching_role_and_department(self):
        env = {"JWT_SECRET": "test-signing-secret-long-enough-for-crm-auth", "JWT_EXPIRES_IN": "8h"}
        cases = [
            ("SEC.SUPERADMIN", "super_admin", True),
            ("sec.superadmin", "department_manager", False),
            ("sec.admin", "department_manager", True),
            ("sec.admin", "super_admin", False),
            ("sec.smm", "smm_employee", True),
            ("sec.smm", "video_editing_employee", False),
            ("sec.video", "video_editing_employee", True),
            ("sec.video", "smm_employee", False),
            ("sec.video", "super_admin", False),
        ]
        with patch.dict(os.environ, env):
            for identifier, account_type, expected_ok in cases:
                with self.subTest(identifier=identifier, account_type=account_type):
                    res = self.api.post(
                        "/api/auth/login",
                        {"identifier": identifier, "password": self.pw, "accountType": account_type},
                        format="json",
                    )
                    if expected_ok:
                        self.assertEqual(res.status_code, 200, res.data)
                    else:
                        self.assertEqual(res.status_code, 403, res.data)
                        self.assertEqual(res.data["code"], "ACCOUNT_TYPE_MISMATCH")

    def test_video_editing_employee_cannot_access_admin_or_smm_resources(self):
        env = {"JWT_SECRET": "test-signing-secret-long-enough-for-crm-auth", "JWT_EXPIRES_IN": "8h"}
        with patch.dict(os.environ, env):
            login_res = self.api.post(
                "/api/auth/login",
                {"identifier": "sec.video", "password": self.pw, "accountType": "video_editing_employee"},
                format="json",
            )
            token = login_res.data["data"]["token"]
            self.api.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
            self.assertEqual(self.api.get("/api/dashboard/admin/smm").status_code, 403)
            self.assertEqual(self.api.get("/api/dashboard/smm").status_code, 403)
            self.assertEqual(self.api.get("/api/tasks/daily-smm").status_code, 403)
            self.assertEqual(self.api.post("/api/tasks", {"title": "Blocked"}, format="json").status_code, 403)
            self.assertEqual(self.api.get("/api/users").status_code, 403)

    def test_security_headers_are_present_on_api_responses(self):
        res = self.api.get("/api/health")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res["X-Content-Type-Options"], "nosniff")
        self.assertEqual(res["X-Frame-Options"], "DENY")
        self.assertEqual(res["Referrer-Policy"], "no-referrer")
        self.assertIn("no-store", res["Cache-Control"])

    def test_logout_closes_session_and_revokes_bearer_token(self):
        env = {"JWT_SECRET": "test-signing-secret-long-enough-for-crm-auth", "JWT_EXPIRES_IN": "8h"}
        with patch.dict(os.environ, env):
            login_res = self.api.post(
                "/api/auth/login",
                {"identifier": "sec.smm", "password": self.pw, "accountType": "smm_employee"},
                format="json",
            )
            self.assertEqual(login_res.status_code, 200)
            token = login_res.data["data"]["token"]
            self.api.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
            logout_res = self.api.post("/api/auth/logout", {}, format="json")
            self.assertEqual(logout_res.status_code, 200, logout_res.data)
            self.assertEqual(self.api.get("/api/auth/me").status_code, 401)
