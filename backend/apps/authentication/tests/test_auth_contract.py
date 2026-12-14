import os
from unittest.mock import patch

import bcrypt
import jwt
from django.test import SimpleTestCase, TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from apps.authentication.serializers import LoginSerializer
from apps.authentication.services import LegacyUser, _refresh_token, _token
from apps.common.models import ActivityLog, Attendance, Department, Notification, Role, User
from apps.notifications.services import _shape as shape_notification


class AuthCompatibilityTests(SimpleTestCase):
    def test_login_endpoint_validates_payload_before_database_access(self):
        response = APIClient().post("/api/auth/login", {"identifier": "admin"}, format="json")

        self.assertEqual(response.status_code, 400)
        self.assertFalse(response.data["success"])
        self.assertEqual(response.data["code"], "VALIDATION_ERROR")

    @patch("apps.authentication.views.login_throttle", return_value=None)
    @patch("apps.authentication.views.login", return_value={"token": "signed-token", "expiresIn": "8h", "user": {"id": 7}})
    def test_login_endpoint_passes_credentials_and_returns_legacy_envelope(self, login_mock, _throttle_mock):
        response = APIClient().post(
            "/api/auth/login",
            {"identifier": " admin ", "password": "example-password"},
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data["success"])
        self.assertEqual(response.data["data"]["token"], "signed-token")
        login_mock.assert_called_once()
        self.assertEqual(login_mock.call_args.args[:2], ("admin", "example-password"))

    def test_login_serializer_trims_identifier_and_requires_password(self):
        serializer = LoginSerializer(data={"identifier": "  sage.admin  ", "password": "secret"})
        self.assertTrue(serializer.is_valid())
        self.assertEqual(serializer.validated_data["identifier"], "sage.admin")
        self.assertFalse(LoginSerializer(data={"identifier": "admin"}).is_valid())

    def test_bcryptjs_2a_hashes_are_accepted(self):
        raw_password = b"hash-compatible-password"
        legacy_hash = bcrypt.hashpw(raw_password, bcrypt.gensalt()).replace(b"$2b$", b"$2a$", 1)
        self.assertTrue(bcrypt.checkpw(raw_password, legacy_hash))

    def test_jwt_uses_legacy_claims_and_issuer(self):
        profile = {"id": 12, "username": "sage.admin", "role": {"name": "admin"}}
        with patch.dict(os.environ, {"JWT_SECRET": "test-signing-secret-long-enough-for-crm-auth", "JWT_EXPIRES_IN": "8h"}):
            token = _token(profile, 34)
            claims = jwt.decode(
                token,
                os.environ["JWT_SECRET"],
                algorithms=["HS256"],
                issuer="sage-crm",
                options={"verify_sub": False},
            )
        self.assertEqual(claims["sub"], 12)
        self.assertEqual(claims["sid"], 34)
        self.assertEqual(claims["role"], "admin")


class LoginDatabaseFlowTests(TestCase):
    def test_existing_account_login_creates_session_and_returns_jwt(self):
        now = timezone.now()
        role = Role.objects.create(name="admin", description="Admin", updated_at=now)
        department = Department.objects.create(name="SMM", description="Social media", updated_at=now)
        raw_password = "test-only-password"
        account = User.objects.create(
            name="Test Administrator", username="test.admin", email="test.admin@example.test",
            password_hash=bcrypt.hashpw(raw_password.encode(), bcrypt.gensalt()).decode(),
            role=role, department=department, status="active",
            created_at=now,
            updated_at=now,
        )

        wrong_type = APIClient().post(
            "/api/auth/login",
            {"identifier": account.username, "password": raw_password, "accountType": "employee"},
            format="json",
        )
        self.assertEqual(wrong_type.status_code, 403)
        self.assertEqual(wrong_type.data["code"], "ACCOUNT_TYPE_MISMATCH")
        self.assertFalse(Attendance.objects.filter(user=account).exists())

        with patch.dict(os.environ, {"JWT_SECRET": "test-secret-key-for-crm-authentication", "JWT_EXPIRES_IN": "8h"}):
            response = APIClient().post(
                "/api/auth/login",
                {"identifier": account.username, "password": raw_password, "accountType": "admin"},
                format="json",
            )

        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data["data"]["user"]["id"], account.id)
        self.assertTrue(response.data["data"]["token"])
        self.assertEqual(Attendance.objects.filter(user=account, session_status="open").count(), 1)
        self.assertTrue(ActivityLog.objects.filter(user=account, action="ATTENDANCE_LOGIN").exists())

    def test_department_manager_uses_admin_account_type_without_becoming_an_admin_role(self):
        now = timezone.now()
        manager_role = Role.objects.create(name="department_manager", description="Manager", updated_at=now)
        account = User.objects.create(
            name="Department Manager", username="department.manager", email="manager@example.test",
            password_hash=bcrypt.hashpw(b"test-manager-password", bcrypt.gensalt()).decode(),
            role=manager_role, status="active", created_at=now, updated_at=now,
        )
        with patch.dict(os.environ, {"JWT_SECRET": "test-secret-key-for-crm-authentication", "JWT_EXPIRES_IN": "8h"}):
            response = APIClient().post("/api/auth/login", {
                "identifier": account.username, "password": "test-manager-password", "accountType": "admin",
            }, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data["data"]["user"]["role"]["name"], "department_manager")


class TokenRefreshFlowTests(TestCase):
    def setUp(self):
        now = timezone.now()
        role = Role.objects.create(name="employee", description="Employee", updated_at=now)
        self.user = User.objects.create(
            name="Refresh Test", username="refresh.test", email="refresh.test@example.test",
            password_hash="unused", role=role, status="active", created_at=now, updated_at=now,
        )
        self.session = Attendance.objects.create(
            user=self.user, login_at=now, session_status="open", work_date=now.date(),
            created_at=now, updated_at=now,
        )
        self.profile = {"id": self.user.id, "username": self.user.username, "role": {"name": "employee"}}

    def test_refresh_returns_a_usable_access_token(self):
        with patch.dict(os.environ, {"JWT_SECRET": "test-secret-key-for-crm-authentication", "JWT_EXPIRES_IN": "8h"}):
            refresh = _refresh_token(self.profile, self.session.id)
            response = APIClient().post("/api/auth/refresh", {"refreshToken": refresh}, format="json")
            self.assertEqual(response.status_code, 200, response.data)
            self.assertTrue(response.data["data"]["token"])
            self.assertEqual(response.data["data"]["user"]["id"], self.user.id)

            client = APIClient()
            client.credentials(HTTP_AUTHORIZATION=f"Bearer {response.data['data']['token']}")
            me = client.get("/api/auth/me")
            self.assertEqual(me.status_code, 200, me.data)

    def test_access_token_cannot_be_used_as_a_refresh_token_or_bearer_token(self):
        with patch.dict(os.environ, {"JWT_SECRET": "test-secret-key-for-crm-authentication", "JWT_EXPIRES_IN": "8h"}):
            access = _token(self.profile, self.session.id)
            response = APIClient().post("/api/auth/refresh", {"refreshToken": access}, format="json")
            self.assertEqual(response.status_code, 401, response.data)

            client = APIClient()
            client.credentials(HTTP_AUTHORIZATION=f"Bearer {_refresh_token(self.profile, self.session.id)}")
            response = client.get("/api/auth/me")
            self.assertEqual(response.status_code, 401, response.data)

    def test_closed_attendance_session_revokes_refresh_token(self):
        with patch.dict(os.environ, {"JWT_SECRET": "test-secret-key-for-crm-authentication", "JWT_EXPIRES_IN": "8h"}):
            refresh = _refresh_token(self.profile, self.session.id)
            Attendance.objects.filter(pk=self.session.id).update(session_status="closed")
            response = APIClient().post("/api/auth/refresh", {"refreshToken": refresh}, format="json")
            self.assertEqual(response.status_code, 401)


class EmployeeRegistrationFlowTests(TestCase):
    def setUp(self):
        self.now = timezone.now()
        self.department = Department.objects.create(name="SMM", description="Social media", updated_at=self.now)
        self.employee_role = Role.objects.create(name="employee", description="Employee", updated_at=self.now)
        self.admin_role = Role.objects.create(name="admin", description="Administrator", updated_at=self.now)

    def test_registration_waits_for_approval_before_login(self):
        User.objects.create(
            name="Administrator", username="admin.approver", email="approver@example.test",
            password_hash="unused", role=self.admin_role, status="active", created_at=self.now, updated_at=self.now,
        )
        response = APIClient().post("/api/auth/register", {
            "name": "New Employee", "username": "new.employee", "email": "new.employee@example.test",
            "departmentId": self.department.id, "password": "a-strong-password", "confirmPassword": "a-strong-password",
        }, format="json")

        self.assertEqual(response.status_code, 202, response.data)
        employee = User.objects.get(username="new.employee")
        self.assertEqual(employee.registration_status, "pending")
        self.assertEqual(employee.status, "inactive")
        self.assertTrue(bcrypt.checkpw(b"a-strong-password", employee.password_hash.encode()))
        self.assertTrue(ActivityLog.objects.filter(action="EMPLOYEE_REGISTRATION_REQUESTED", entity_id=employee.id).exists())
        self.assertEqual(Notification.objects.filter(title="Employee registration request").count(), 1)
        notification = Notification.objects.get(title="Employee registration request")
        self.assertEqual(shape_notification(notification)["link"], "/employees")

        login = APIClient().post("/api/auth/login", {
            "identifier": employee.username, "password": "a-strong-password", "accountType": "employee",
        }, format="json")
        self.assertEqual(login.status_code, 403)
        self.assertEqual(login.data["code"], "REGISTRATION_PENDING")
        self.assertFalse(Attendance.objects.filter(user=employee).exists())

    def test_registration_returns_field_error_for_duplicate_email(self):
        User.objects.create(
            name="Existing Employee", username="existing.employee", email="duplicate@example.test",
            password_hash="unused", role=self.employee_role, department=self.department,
            status="active", created_at=self.now, updated_at=self.now,
        )
        response = APIClient().post("/api/auth/register", {
            "name": "New Employee", "username": "new.employee", "email": "duplicate@example.test",
            "departmentId": self.department.id, "password": "a-strong-password", "confirmPassword": "a-strong-password",
        }, format="json")

        self.assertEqual(response.status_code, 400, response.data)
        self.assertIn("Use a different email or sign in", str(response.data["errors"]["email"]))
        self.assertEqual(User.objects.filter(username="new.employee").count(), 0)

    def test_registration_is_not_saved_without_active_super_admin_recipient(self):
        response = APIClient().post("/api/auth/register", {
            "name": "New Employee", "username": "new.employee", "email": "new.employee@example.test",
            "departmentId": self.department.id, "password": "a-strong-password", "confirmPassword": "a-strong-password",
        }, format="json")

        self.assertEqual(response.status_code, 503, response.data)
        self.assertEqual(response.data["code"], "REGISTRATION_ADMIN_UNAVAILABLE")
        self.assertFalse(User.objects.filter(username="new.employee").exists())

    def test_admin_can_approve_registration_and_employee_can_login(self):
        admin = User.objects.create(
            name="Administrator", username="admin.approver", email="approver@example.test",
            password_hash="unused", role=self.admin_role, status="active", created_at=self.now, updated_at=self.now,
        )
        employee = User.objects.create(
            name="New Employee", username="new.employee", email="new.employee@example.test",
            password_hash=bcrypt.hashpw(b"a-strong-password", bcrypt.gensalt()).decode(),
            role=self.employee_role, department=self.department, status="inactive", registration_status="pending",
            created_at=self.now, updated_at=self.now,
        )
        admin_identity = LegacyUser({
            "id": admin.id, "role": {"id": self.admin_role.id, "name": "admin"}, "department": None,
        })
        client = APIClient()
        client.force_authenticate(user=admin_identity)
        queue = client.get("/api/users/registration-requests")
        self.assertEqual(queue.status_code, 200)
        self.assertEqual(queue.data["data"]["count"], 1)
        approved = client.patch(f"/api/users/{employee.id}/registration-approval", {"decision": "approve"}, format="json")
        self.assertEqual(approved.status_code, 200, approved.data)

        with patch.dict(os.environ, {"JWT_SECRET": "test-secret-key-for-crm-authentication", "JWT_EXPIRES_IN": "8h"}):
            login = APIClient().post("/api/auth/login", {
                "identifier": employee.username, "password": "a-strong-password", "accountType": "employee",
            }, format="json")
        self.assertEqual(login.status_code, 200, login.data)
        employee.refresh_from_db()
        self.assertEqual(employee.registration_status, "approved")
        self.assertEqual(employee.status, "active")
