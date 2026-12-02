from django.test import TestCase
from django.utils import timezone
from uuid import uuid4

from apps.authentication.services import LegacyUser
from apps.common.models import Client, ClientApprovalEvent, Content, Department, Revision, Role, Task, User
from apps.content.services import finalize_approval, list_content, record_client_response, submit_for_approval


class ClientApprovalWorkflowTests(TestCase):
    def setUp(self):
        now = timezone.now()
        self.smm = Department.objects.create(name="SMM", created_at=now, updated_at=now)
        self.video = Department.objects.create(name="Video Editing", created_at=now, updated_at=now)
        self.departments = {"SEO": Department.objects.create(name="SEO", created_at=now, updated_at=now),
                            "Web Development": Department.objects.create(name="Web Development", created_at=now, updated_at=now),
                            "Videography": Department.objects.create(name="Videography", created_at=now, updated_at=now)}
        self.employee_role = Role.objects.create(name="employee", created_at=now, updated_at=now)
        self.smm_user = User.objects.create(name="SMM User", username="smm", email="smm@example.test", password_hash="x", role=self.employee_role, department=self.smm, created_at=now, updated_at=now)
        self.editor = User.objects.create(name="Editor", username="editor", email="editor@example.test", password_hash="x", role=self.employee_role, department=self.video, created_at=now, updated_at=now)
        self.actor = LegacyUser({"id": self.smm_user.id, "name": "SMM User", "role": {"id": self.employee_role.id, "name": "employee"}, "department": {"id": self.smm.id, "name": "SMM"}})
        self.client = Client.objects.create(name="Client A", created_at=now, updated_at=now)
        self.content = Content.objects.create(sheet_row_id=1001, client=self.client, department="Video Editing", content_topic="Instagram Reel", assigned_to=self.editor, designer=self.editor, created_at=now, updated_at=now)

    def test_correction_creates_linked_task_and_keeps_response_history(self):
        submission = submit_for_approval(self.content.sheet_row_id, {"submission_link": "https://example.test/draft"}, self.actor)
        approval = record_client_response(submission.id, {"response_status": "changes_requested", "client_feedback": "Please change music and logo."}, self.actor)

        self.content.refresh_from_db()
        task = Task.objects.get(pk=approval.correction_task_id)
        revision = Revision.objects.get(task=task)
        self.assertEqual(approval.submission_version, 1)
        self.assertEqual(approval.client_feedback, "Please change music and logo.")
        self.assertEqual(task.content_id, self.content.id)
        self.assertEqual(task.department_id, self.video.id)
        self.assertEqual(task.assignee_id, self.editor.id)
        self.assertEqual(task.description, "Please change music and logo.")
        self.assertEqual(revision.revision_number, 1)
        self.assertEqual(ClientApprovalEvent.objects.filter(approval=approval).count(), 1)
        self.assertEqual(ClientApprovalEvent.objects.get(approval=approval).client_feedback, "Please change music and logo.")
        repeated = record_client_response(submission.id, {"response_status": "changes_requested", "client_feedback": "Please change music and logo."}, self.actor)
        self.assertEqual(repeated.correction_task_id, approval.correction_task_id)
        self.assertEqual(Task.objects.filter(content_id=self.content.id).count(), 1)
        self.assertEqual(self.content.approval_status, "changes_requested")
        self.assertEqual(self.content.revision_count, 1)

    def test_final_approval_requires_recorded_approval_response(self):
        submission = submit_for_approval(self.content.sheet_row_id, {}, self.actor)
        approved = record_client_response(submission.id, {"response_status": "approved"}, self.actor)
        finalized = finalize_approval(approved.id, self.actor)
        self.content.refresh_from_db()
        self.assertEqual(finalized.response_status, "final_approved")
        self.assertEqual(self.content.approval_status, "final_approved")
        self.assertEqual(self.content.status, "approved")

    def test_submission_retry_with_same_request_id_does_not_duplicate_version(self):
        request_id = str(uuid4())
        first = submit_for_approval(self.content.sheet_row_id, {"request_id": request_id}, self.actor)
        retry = submit_for_approval(self.content.sheet_row_id, {"request_id": request_id}, self.actor)
        self.assertEqual(first.id, retry.id)
        self.assertEqual(self.content.client_approvals.count(), 1)

    def test_smm_can_review_content_from_other_departments(self):
        rows = list_content(self.actor)
        self.assertEqual([row["id"] for row in rows["items"]], [self.content.sheet_row_id])

    def test_corrections_route_to_seo_web_videography_and_smm_teams(self):
        departments = {**self.departments, "SMM": self.smm}
        for index, (name, department) in enumerate(departments.items(), start=1):
            member = User.objects.create(name=f"{name} member", username=f"member-{index}", email=f"member-{index}@example.test", password_hash="x", role=self.employee_role, department=department, created_at=timezone.now(), updated_at=timezone.now())
            item = Content.objects.create(sheet_row_id=2000 + index, client=self.client, department=name, content_topic=f"{name} content", assigned_to=member, created_at=timezone.now(), updated_at=timezone.now())
            submitted = submit_for_approval(item.sheet_row_id, {}, self.actor)
            response = record_client_response(submitted.id, {"response_status": "changes_requested", "client_feedback": f"Fix for {name}."}, self.actor)
            task = Task.objects.get(pk=response.correction_task_id)
            self.assertEqual(task.department_id, department.id)
            self.assertEqual(task.assignee_id, member.id)
