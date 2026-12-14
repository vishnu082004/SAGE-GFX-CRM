from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from apps.authentication.services import _token
from apps.common.models import ActivityLog, Attendance, Department, Lead, LeadProposal, Role, User


class LeadsModuleTests(TestCase):
    def setUp(self):
        now = timezone.now()
        self.admin_role = Role.objects.create(name="admin", created_at=now, updated_at=now)
        self.emp_role = Role.objects.create(name="employee", created_at=now, updated_at=now)
        self.smm = Department.objects.create(name="SMM", created_at=now, updated_at=now)
        self.admin = User.objects.create(
            name="Admin", username="lead-admin", email="lead-admin@example.test",
            password_hash="x", role=self.admin_role, status="active", created_at=now, updated_at=now,
        )
        self.employee = User.objects.create(
            name="Emp", username="lead-emp", email="lead-emp@example.test",
            password_hash="x", role=self.emp_role, department=self.smm, status="active", created_at=now, updated_at=now,
        )
        admin_session = Attendance.objects.create(
            user=self.admin, login_at=now, session_status="open", work_date=now.date(), created_at=now, updated_at=now,
        )
        emp_session = Attendance.objects.create(
            user=self.employee, login_at=now, session_status="open", work_date=now.date(), created_at=now, updated_at=now,
        )
        self.admin_token = _token({"id": self.admin.id, "username": self.admin.username, "role": {"name": "admin"}}, admin_session.id)
        self.emp_token = _token({"id": self.employee.id, "username": self.employee.username, "role": {"name": "employee"}}, emp_session.id)
        self.client_api = APIClient()

    def test_leads_require_admin_role(self):
        unauth = self.client_api.get("/api/leads")
        self.assertEqual(unauth.status_code, 401)
        self.client_api.credentials(HTTP_AUTHORIZATION=f"Bearer {self.emp_token}")
        forbidden = self.client_api.get("/api/leads")
        self.assertEqual(forbidden.status_code, 403)

    def test_lead_and_proposal_lifecycle(self):
        self.client_api.credentials(HTTP_AUTHORIZATION=f"Bearer {self.admin_token}")
        created = self.client_api.post("/api/leads", {
            "name": "Acme Marketing",
            "company": "Acme Corp",
            "status": "new",
            "estimatedValue": "25000.00",
            "departmentId": self.smm.id,
            "assignedToId": self.employee.id,
        }, format="json")
        self.assertEqual(created.status_code, 201)
        lead_id = created.data["data"]["lead"]["id"]

        fetched = self.client_api.get(f"/api/leads/{lead_id}")
        self.assertEqual(fetched.status_code, 200)
        self.assertEqual(fetched.data["data"]["lead"]["name"], "Acme Marketing")

        proposal = self.client_api.post(f"/api/leads/{lead_id}/proposals", {
            "title": "Q1 Retainer",
            "amount": "25000.00",
            "status": "sent",
            "deliveryChannel": "email",
        }, format="json")
        self.assertEqual(proposal.status_code, 201)
        proposal_id = proposal.data["data"]["proposal"]["id"]

        lead = Lead.objects.get(pk=lead_id)
        self.assertEqual(lead.status, "proposal")

        status_res = self.client_api.patch(f"/api/leads/proposals/{proposal_id}/status", {"status": "accepted"}, format="json")
        self.assertEqual(status_res.status_code, 200)
        self.assertEqual(LeadProposal.objects.get(pk=proposal_id).status, "accepted")

        deleted = self.client_api.delete(f"/api/leads/{lead_id}")
        self.assertEqual(deleted.status_code, 200)
        self.assertFalse(Lead.objects.filter(pk=lead_id).exists())
        self.assertTrue(ActivityLog.objects.filter(entity_type="lead", entity_id=lead_id, action="DELETE_LEAD").exists())
