from datetime import timedelta

from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from apps.authentication.services import _token
from apps.common.models import (
    Attendance,
    Client,
    ClientEditorAssignment,
    Content,
    Department,
    Notification,
    Project,
    Revision,
    Role,
    Task,
    User,
)


class VideoEditorSmmAdminIntegrationTests(TestCase):
    def setUp(self):
        now = timezone.now()
        self.today = timezone.localdate()
        self.admin_role, _ = Role.objects.get_or_create(name="admin", defaults={"created_at": now, "updated_at": now})
        self.emp_role, _ = Role.objects.get_or_create(name="employee", defaults={"created_at": now, "updated_at": now})
        self.smm_dept, _ = Department.objects.get_or_create(name="SMM", defaults={"created_at": now, "updated_at": now})
        self.video_dept, _ = Department.objects.get_or_create(name="Video Editing", defaults={"created_at": now, "updated_at": now})
        self.seo_dept, _ = Department.objects.get_or_create(name="SEO", defaults={"created_at": now, "updated_at": now})

        self.admin = User.objects.create(
            name="Super Admin", username="vdo-admin", email="vdo-admin@example.test",
            password_hash="x", role=self.admin_role, status="active", registration_status="approved",
            created_at=now, updated_at=now,
        )
        self.smm_user = User.objects.create(
            name="SMM Lead", username="vdo-smm", email="vdo-smm@example.test",
            password_hash="x", role=self.emp_role, department=self.smm_dept, status="active",
            registration_status="approved", created_at=now, updated_at=now,
        )
        self.editor = User.objects.create(
            name="Vikram Editor", username="vdo-editor", email="vdo-editor@example.test",
            designation="Senior Video Editor", password_hash="x", role=self.emp_role,
            department=self.video_dept, status="active", registration_status="approved",
            created_at=now, updated_at=now,
        )
        self.seo_user = User.objects.create(
            name="Neha SEO", username="vdo-seo", email="vdo-seo@example.test",
            password_hash="x", role=self.emp_role, department=self.seo_dept, status="active",
            registration_status="approved", created_at=now, updated_at=now,
        )

        self.client_row = Client.objects.create(name="Studio Client", client_code="CL901", status="active", created_at=now, updated_at=now)
        ClientEditorAssignment.objects.create(client=self.client_row, user=self.editor, assigned_at=now)
        self.project = Project.objects.create(
            client=self.client_row, name="Holiday Reels", department=self.smm_dept,
            created_by=self.smm_user, created_at=now, updated_at=now,
        )

        self.admin_token = self._login_token(self.admin, now)
        self.smm_token = self._login_token(self.smm_user, now)
        self.editor_token = self._login_token(self.editor, now)
        self.seo_token = self._login_token(self.seo_user, now)
        self.api = APIClient()

    def _login_token(self, user, now):
        sess = Attendance.objects.create(user=user, login_at=now, session_status="open", work_date=self.today, created_at=now, updated_at=now)
        return _token({"id": user.id, "username": user.username, "role": {"name": user.role.name}}, sess.id)

    def _as(self, token):
        self.api.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")

    def test_video_editor_dashboard_permissions_and_end_to_end_smm_handoff(self):
        # 1. Non-video-editing employee gets 403 on video-editor dashboard
        self._as(self.seo_token)
        self.assertEqual(self.api.get("/api/dashboard/video-editor").status_code, 403)
        self._as(self.smm_token)
        self.assertEqual(self.api.get("/api/dashboard/video-editor").status_code, 403)

        # 2. SMM creates Content Calendar Reel assigned to Video Editor across departments
        created_content = self.api.post("/api/content", {
            "contentDate": (self.today + timedelta(days=3)).isoformat(),
            "clientId": self.client_row.id,
            "department": "SMM",
            "platform": "Instagram",
            "contentType": "Reel",
            "topic": "Product Reveal Reel",
            "assignedToId": self.smm_user.id,
            "designerId": self.editor.id,
            "productionStatus": "planning",
            "assetLink": "https://drive.google.com/drive/folders/raw-assets",
        }, format="json")
        self.assertEqual(created_content.status_code, 201)
        sheet_row_id = created_content.data["data"]["item"]["id"]

        # 3. SMM creates linked Editor Task in Video Editing department
        created_task = self.api.post("/api/tasks", {
            "title": "Cut Product Reveal Reel",
            "clientId": self.client_row.id,
            "projectId": self.project.id,
            "departmentId": self.video_dept.id,
            "assigneeId": self.editor.id,
            "contentId": sheet_row_id,
            "priority": "high",
            "dueDate": (self.today + timedelta(days=1)).isoformat(),
        }, format="json")
        self.assertEqual(created_task.status_code, 201)
        task_id = created_task.data["data"]["task"]["id"]

        # 4. Video Editor loads /api/dashboard/video-editor and sees client, project, task, and content
        self._as(self.editor_token)
        dash = self.api.get("/api/dashboard/video-editor")
        self.assertEqual(dash.status_code, 200)
        payload = dash.data["data"]
        self.assertEqual(payload["counts"]["assignedClients"], 1)
        self.assertEqual(payload["counts"]["assignedProjects"], 1)
        self.assertEqual(payload["counts"]["openTasks"], 1)
        self.assertEqual(payload["counts"]["assignedContent"], 1)
        self.assertEqual(payload["tasks"][0]["content"]["id"], sheet_row_id)
        self.assertEqual(payload["contentItems"][0]["id"], sheet_row_id)

        # 5. Video Editor cannot access SMM Daily Checklists or SMM Dashboard
        self.assertEqual(self.api.get("/api/dashboard/smm").status_code, 403)
        self.assertEqual(self.api.get("/api/tasks/daily-smm").status_code, 403)

        # 6. Video Editor submits render link -> smm_review + updates task status -> pending_approval
        submit_res = self.api.post(f"/api/content/{sheet_row_id}/actions/editor-submit", {
            "status": "smm_review",
            "finalDeliveryLink": "https://drive.google.com/file/d/final-reel-cut",
            "notes": "Color graded & beat synced.",
        }, format="json")
        self.assertEqual(submit_res.status_code, 200)
        self.assertEqual(submit_res.data["data"]["item"]["status"], "smm_review")
        self.assertEqual(submit_res.data["data"]["item"]["finalDeliveryLink"], "https://drive.google.com/file/d/final-reel-cut")
        self.assertTrue(Notification.objects.filter(user=self.smm_user).exists())

        status_res = self.api.patch(f"/api/tasks/{task_id}/status", {"status": "pending_approval"}, format="json")
        self.assertEqual(status_res.status_code, 200)
        self.assertEqual(status_res.data["data"]["task"]["status"], "pending_approval")

        # 7. SMM sees the submission immediately on SMM dashboard & Content list
        self._as(self.smm_token)
        smm_dash = self.api.get("/api/dashboard/smm")
        self.assertEqual(smm_dash.status_code, 200)
        self.assertGreaterEqual(smm_dash.data["data"]["counts"]["pendingApproval"], 1)

        # 8. Client requests changes -> Revision created -> Video Editor completes revision via editor-submit
        content_obj = Content.objects.get(sheet_row_id=sheet_row_id)
        approval_res = self.api.post(f"/api/content/{sheet_row_id}/approvals/submit", {
            "submissionLink": "https://drive.google.com/file/d/final-reel-cut",
            "channel": "whatsapp",
        }, format="json")
        self.assertEqual(approval_res.status_code, 201)
        approval_id = approval_res.data["data"]["approval"]["id"]

        change_res = self.api.patch(f"/api/content/approvals/{approval_id}/response", {
            "responseStatus": "changes_requested",
            "clientFeedback": "Trim intro by 2 seconds.",
            "assignedToId": self.editor.id,
        }, format="json")
        self.assertEqual(change_res.status_code, 200)

        self._as(self.editor_token)
        editor_rev_dash = self.api.get("/api/dashboard/video-editor").data["data"]
        self.assertEqual(editor_rev_dash["counts"]["openRevisions"], 1)
        self.assertEqual(editor_rev_dash["revisions"][0]["feedback"], "Trim intro by 2 seconds.")

        rev_submit = self.api.post(f"/api/content/{sheet_row_id}/actions/editor-submit", {
            "status": "smm_review",
            "finalDeliveryLink": "https://drive.google.com/file/d/final-reel-v2",
            "notes": "Trimmed intro cleanly.",
        }, format="json")
        self.assertEqual(rev_submit.status_code, 200)
        rev_row = Revision.objects.get(content=content_obj)
        self.assertEqual(rev_row.status, "completed")
        self.assertEqual(Task.objects.get(pk=rev_row.task_id).status, "completed")

        # 9. Admin dashboard reflects Video Editing department metrics accurately
        self._as(self.admin_token)
        admin_dash = self.api.get("/api/dashboard/admin")
        self.assertEqual(admin_dash.status_code, 200)
        dept_names = {d["name"]: d for d in admin_dash.data["data"]["departmentOverview"]}
        self.assertIn("Video Editing", dept_names)
        self.assertGreaterEqual(dept_names["Video Editing"]["totalTasks"], 2)

        # 10. Client overview & Project detail surface live Content deliverables cleanly
        client_ov = self.api.get(f"/api/clients/{self.client_row.id}/overview")
        self.assertEqual(client_ov.status_code, 200)
        self.assertEqual(client_ov.data["data"]["summary"]["contentCount"], 1)
        self.assertEqual(client_ov.data["data"]["content"][0]["id"], sheet_row_id)

        proj_det = self.api.get(f"/api/projects/{self.project.id}/detail")
        self.assertEqual(proj_det.status_code, 200)
        self.assertEqual(proj_det.data["data"]["content"][0]["id"], sheet_row_id)

    def test_smm_assigns_task_and_reviews_video_editor_handoff(self):
        # 1. SMM assigns task directly to Video Editor without prior ClientEditorAssignment on a second client
        client2 = Client.objects.create(name="Launch Client", client_code="CL902", status="active", created_at=timezone.now(), updated_at=timezone.now())
        self._as(self.smm_token)
        content_res = self.api.post("/api/content", {
            "contentDate": (self.today + timedelta(days=4)).isoformat(),
            "clientId": client2.id,
            "department": "SMM",
            "platform": "Instagram",
            "contentType": "Reel",
            "topic": "Synced Teaser Cut",
            "assignedToId": self.smm_user.id,
            "designerId": self.editor.id,
            "productionStatus": "planning",
        }, format="json")
        self.assertEqual(content_res.status_code, 201)
        sheet_row_id = content_res.data["data"]["item"]["id"]

        task_res = self.api.post("/api/tasks", {
            "title": "Edit Launch Teaser Reel",
            "clientId": client2.id,
            "departmentId": self.video_dept.id,
            "assigneeId": self.editor.id,
            "contentId": sheet_row_id,
            "priority": "high",
            "dueDate": (self.today + timedelta(days=2)).isoformat(),
        }, format="json")
        self.assertEqual(task_res.status_code, 201)
        task_id = task_res.data["data"]["task"]["id"]

        # Video Editor receives assignment notification + sees task & client2 on dashboard
        self.assertTrue(Notification.objects.filter(user=self.editor, related_task_id=task_id, type="task_assigned").exists())
        smm_dash = self.api.get("/api/dashboard/smm").data["data"]
        self.assertGreaterEqual(smm_dash["counts"]["activeEditorTasks"], 1)
        self.assertEqual(smm_dash["editorTasks"][0]["id"], task_id)

        # 2. Video Editor starts task & sends for SMM review -> Content moves in_production -> smm_review
        self._as(self.editor_token)
        self.assertEqual(self.api.patch(f"/api/tasks/{task_id}/status", {"status": "in_progress"}, format="json").status_code, 200)
        self.assertEqual(Content.objects.get(sheet_row_id=sheet_row_id).status, "in_production")

        self.assertEqual(self.api.patch(f"/api/tasks/{task_id}/status", {"status": "pending_approval"}, format="json").status_code, 200)
        self.assertEqual(Content.objects.get(sheet_row_id=sheet_row_id).status, "smm_review")

        # 3. SMM requests revision then approves & completes after editor resubmit
        self._as(self.smm_token)
        detail = self.api.get(f"/api/tasks/{task_id}").data["data"]
        self.assertTrue(detail["permissions"]["canReview"])
        self.assertTrue(detail["permissions"]["canChangeStatus"])

        rev_res = self.api.patch(f"/api/tasks/{task_id}/status", {"status": "revision_required"}, format="json")
        self.assertEqual(rev_res.status_code, 200)
        self.assertEqual(Content.objects.get(sheet_row_id=sheet_row_id).status, "revision_requested")
        self.assertTrue(Notification.objects.filter(user=self.editor, related_task_id=task_id, type="revision_request").exists())

        # Admin still cannot bypass employee status workflow directly
        self._as(self.admin_token)
        self.assertEqual(self.api.patch(f"/api/tasks/{task_id}/status", {"status": "completed"}, format="json").status_code, 403)

        # SMM can approve final completion
        self._as(self.smm_token)
        done_res = self.api.patch(f"/api/tasks/{task_id}/status", {"status": "completed"}, format="json")
        self.assertEqual(done_res.status_code, 200)
        self.assertEqual(done_res.data["data"]["task"]["status"], "completed")
