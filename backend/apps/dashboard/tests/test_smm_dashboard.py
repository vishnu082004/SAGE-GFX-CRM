from datetime import timedelta

from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from apps.authentication.services import _token
from apps.common.models import Attendance, Client, Content, Department, Role, Task, User
from apps.tasks.daily_smm import checklist_detail, save_checklist


class SmmDashboardAndAdminIntegrationTests(TestCase):
    def setUp(self):
        now = timezone.now()
        self.today = timezone.localdate()
        self.admin_role, _ = Role.objects.get_or_create(name="admin", defaults={"created_at": now, "updated_at": now})
        self.emp_role, _ = Role.objects.get_or_create(name="employee", defaults={"created_at": now, "updated_at": now})
        self.smm_dept, _ = Department.objects.get_or_create(name="SMM", defaults={"created_at": now, "updated_at": now})
        self.seo_dept, _ = Department.objects.get_or_create(name="SEO", defaults={"created_at": now, "updated_at": now})

        self.admin = User.objects.create(
            name="Super Admin", username="smm-int-admin", email="smm-int-admin@example.test",
            password_hash="x", role=self.admin_role, status="active", registration_status="approved",
            created_at=now, updated_at=now,
        )
        self.smm_emp = User.objects.create(
            name="Aarav SMM", username="aarav-smm", email="aarav-smm@example.test",
            employee_code="EMP101", designation="Social Media Strategist",
            password_hash="x", role=self.emp_role, department=self.smm_dept, status="active",
            registration_status="approved", created_at=now, updated_at=now,
        )
        self.seo_emp = User.objects.create(
            name="Maya SEO", username="maya-seo", email="maya-seo@example.test",
            password_hash="x", role=self.emp_role, department=self.seo_dept, status="active",
            registration_status="approved", created_at=now, updated_at=now,
        )
        self.client_a = Client.objects.create(name="Client Alpha", client_code="CL101", status="active", created_at=now, updated_at=now)
        self.client_b = Client.objects.create(name="Client Beta", client_code="CL102", status="active", created_at=now, updated_at=now)

        Content.objects.create(
            sheet_row_id=880101, client=self.client_a, department="SMM", content_date=self.today,
            final_deadline=self.today, published_date=self.today - timedelta(days=1),
            content_topic="Alpha Reel", platform="Instagram", status="in_production",
            approval_status="pending", publishing_status="scheduled", assigned_to=self.smm_emp,
            created_at=now, updated_at=now,
        )
        Task.objects.create(
            title="Write Alpha Caption", client=self.client_a, department=self.smm_dept,
            assignee=self.smm_emp, created_by=self.admin, due_date=self.today,
            priority="high", status="to_do", created_at=now, updated_at=now,
        )
        Task.objects.create(
            title="Overdue Beta Audit", client=self.client_b, department=self.smm_dept,
            assignee=self.smm_emp, created_by=self.admin, due_date=self.today - timedelta(days=2),
            priority="urgent", status="in_progress", created_at=now, updated_at=now,
        )
        Task.objects.create(
            title="Done Alpha Report", client=self.client_a, department=self.smm_dept,
            assignee=self.smm_emp, created_by=self.admin, due_date=self.today,
            priority="medium", status="completed", completed_at=now, created_at=now, updated_at=now,
        )

        # Save 1 completed activity for Client Alpha today
        from apps.authentication.services import LegacyUser
        smm_actor = LegacyUser({
            "id": self.smm_emp.id,
            "name": self.smm_emp.name,
            "role": {"id": self.emp_role.id, "name": "employee"},
            "department": {"id": self.smm_dept.id, "name": "SMM"},
        })
        cl = checklist_detail(self.client_a.id, smm_actor, self.today.isoformat())
        changes = [
            {"activity_key": act["key"], "item_key": it["key"], "is_completed": act["key"] == "preparation"}
            for act in cl["activities"] for it in act["items"]
        ]
        save_checklist(self.client_a.id, self.today, changes, smm_actor)

        admin_sess = Attendance.objects.create(user=self.admin, login_at=now, session_status="open", work_date=self.today, created_at=now, updated_at=now)
        smm_sess = Attendance.objects.create(user=self.smm_emp, login_at=now, session_status="open", work_date=self.today, created_at=now, updated_at=now)
        seo_sess = Attendance.objects.create(user=self.seo_emp, login_at=now, session_status="open", work_date=self.today, created_at=now, updated_at=now)

        self.admin_token = _token({"id": self.admin.id, "username": self.admin.username, "role": {"name": "admin"}}, admin_sess.id)
        self.smm_token = _token({"id": self.smm_emp.id, "username": self.smm_emp.username, "role": {"name": "employee"}}, smm_sess.id)
        self.seo_token = _token({"id": self.seo_emp.id, "username": self.seo_emp.username, "role": {"name": "employee"}}, seo_sess.id)
        self.api = APIClient()

    def test_any_smm_employee_receives_smm_dashboard(self):
        self.api.credentials(HTTP_AUTHORIZATION=f"Bearer {self.smm_token}")
        res = self.api.get("/api/dashboard/smm")
        self.assertEqual(res.status_code, 200)
        data = res.data["data"]
        self.assertEqual(data["employee"]["department"], "SMM")
        self.assertEqual(data["counts"]["pendingApproval"], 1)
        self.assertEqual(data["counts"]["inProduction"], 1)
        self.assertEqual(data["counts"]["scheduledToday"], 1)
        self.assertEqual(data["counts"]["dueToday"], 1)
        self.assertEqual(data["counts"]["highPriority"], 2)
        self.assertEqual(data["dailyChecklist"]["completedActivities"], 1)

        # Legacy /sophia alias continues working for any SMM user
        alias = self.api.get("/api/dashboard/sophia")
        self.assertEqual(alias.status_code, 200)

    def test_non_smm_employee_cannot_access_smm_dashboard(self):
        self.api.credentials(HTTP_AUTHORIZATION=f"Bearer {self.seo_token}")
        res = self.api.get("/api/dashboard/smm")
        self.assertEqual(res.status_code, 403)

    def test_admin_smm_analytics_requires_admin_and_returns_real_data(self):
        unauth = APIClient().get("/api/dashboard/admin/smm")
        self.assertEqual(unauth.status_code, 401)

        self.api.credentials(HTTP_AUTHORIZATION=f"Bearer {self.smm_token}")
        self.assertEqual(self.api.get("/api/dashboard/admin/smm").status_code, 403)

        self.api.credentials(HTTP_AUTHORIZATION=f"Bearer {self.admin_token}")
        res = self.api.get("/api/dashboard/admin/smm")
        self.assertEqual(res.status_code, 200)
        body = res.data["data"]
        ov = body["overview"]
        self.assertEqual(ov["totalSmmEmployees"], 1)
        self.assertEqual(ov["activeSmmEmployees"], 1)
        self.assertEqual(ov["totalAssignedTasks"], 3)
        self.assertEqual(ov["pendingTasks"], 1)
        self.assertEqual(ov["inProgressTasks"], 1)
        self.assertEqual(ov["completedTasks"], 1)
        self.assertEqual(ov["overdueTasks"], 1)
        self.assertEqual(ov["completedDailyActivities"], 1)
        self.assertEqual(ov["pendingContentApprovals"], 1)
        self.assertEqual(ov["contentInProduction"], 1)
        self.assertEqual(ov["scheduledPosts"], 1)

        emp = body["employees"][0]
        self.assertEqual(emp["name"], "Aarav SMM")
        self.assertEqual(emp["completionPercentage"], 33)
        self.assertEqual(emp["tasksCompletedToday"], 1)
        self.assertEqual(len(emp["assignedClients"]), 2)

        # Client filter works accurately
        filtered = self.api.get(f"/api/dashboard/admin/smm?client_id={self.client_a.id}&status=completed")
        self.assertEqual(filtered.status_code, 200)
        self.assertEqual(filtered.data["data"]["overview"]["totalAssignedTasks"], 1)
        self.assertEqual(filtered.data["data"]["overview"]["completedTasks"], 1)
        self.assertEqual(len(filtered.data["data"]["clients"]), 1)
        self.assertEqual(filtered.data["data"]["clients"][0]["completedActivities"], 1)
