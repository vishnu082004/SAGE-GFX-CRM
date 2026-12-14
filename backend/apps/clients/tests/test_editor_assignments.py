from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from apps.authentication.services import _token
from apps.common.models import (
    Attendance,
    ActivityLog,
    Client,
    ClientEditorAssignment,
    Department,
    Project,
    Role,
    Task,
    User,
)


class ClientEditorAssignmentTests(TestCase):
    def setUp(self):
        now = timezone.now()
        self.admin_role = Role.objects.create(name="admin", created_at=now, updated_at=now)
        self.employee_role = Role.objects.create(name="employee", created_at=now, updated_at=now)
        self.video = Department.objects.create(name="Video Editing", created_at=now, updated_at=now)
        self.legacy_video = Department.objects.create(name="Video & Reel Editing", created_at=now, updated_at=now)
        self.seo = Department.objects.create(name="SEO", created_at=now, updated_at=now)
        self.admin = self._user("ed-admin", "Editor Admin", self.admin_role, None, now)
        self.editor = self._user("ed-video", "Video Editor", self.employee_role, self.video, now)
        self.other_editor = self._user("ed-other", "Other Editor", self.employee_role, self.legacy_video, now)
        self.unrelated_employee = self._user("ed-seo", "SEO Employee", self.employee_role, self.seo, now)
        self.assigned_client = Client.objects.create(name="Assigned client", created_at=now, updated_at=now)
        self.other_client = Client.objects.create(name="Other client", created_at=now, updated_at=now)
        self.assigned_project = Project.objects.create(
            client=self.assigned_client, name="Assigned project", department=self.video,
            created_by=self.admin, created_at=now, updated_at=now,
        )
        self.other_project = Project.objects.create(
            client=self.other_client, name="Other project", department=self.video,
            created_by=self.admin, created_at=now, updated_at=now,
        )
        ClientEditorAssignment.objects.create(
            client=self.assigned_client, user=self.editor, assigned_at=now,
        )
        self.assigned_task = Task.objects.create(
            title="Editor task", client=self.assigned_client, project=self.assigned_project,
            department=self.video, assignee=self.editor, created_by=self.admin,
            created_at=now, updated_at=now,
        )
        self.private_task = Task.objects.create(
            title="Private task", client=self.assigned_client, project=self.assigned_project,
            department=self.video, assignee=self.other_editor, created_by=self.admin,
            created_at=now, updated_at=now,
        )
        ActivityLog.objects.create(
            user=self.admin, action="PROJECT_STATUS_CHANGE", entity_type="project",
            entity_id=self.assigned_project.id, description="Project status updated",
            created_at=now,
        )
        ActivityLog.objects.create(
            user=self.admin, action="PROJECT_STATUS_CHANGE", entity_type="project",
            entity_id=self.other_project.id, description="Unassigned project update",
            created_at=now,
        )
        self.admin_token = self._token_for(self.admin, now)
        self.editor_token = self._token_for(self.editor, now)
        self.other_editor_token = self._token_for(self.other_editor, now)
        self.unrelated_employee_token = self._token_for(self.unrelated_employee, now)
        self.api = APIClient()

    def _user(self, username, name, role, department, now):
        return User.objects.create(
            name=name, username=username, email=f"{username}@example.test",
            password_hash="x", role=role, department=department, status="active",
            created_at=now, updated_at=now,
        )

    def _token_for(self, user, now):
        session = Attendance.objects.create(
            user=user, login_at=now, session_status="open", work_date=now.date(),
            created_at=now, updated_at=now,
        )
        return _token(
            {"id": user.id, "username": user.username, "role": {"name": user.role.name}},
            session.id,
        )

    def _as(self, token):
        self.api.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")

    def test_editor_sees_only_assigned_clients_and_authorized_projects_and_tasks(self):
        self._as(self.editor_token)

        clients = self.api.get("/api/clients/assigned")
        self.assertEqual(clients.status_code, 200)
        self.assertEqual([row["id"] for row in clients.data["data"]["clients"]], [self.assigned_client.id])

        projects = self.api.get("/api/projects")
        self.assertEqual(projects.status_code, 200)
        rows = projects.data["data"]["projects"]
        self.assertEqual([row["id"] for row in rows], [self.assigned_project.id])
        project = rows[0]
        self.assertEqual(project["taskStatusSummary"]["to_do"], 2)
        self.assertEqual(project["remainingTaskCount"], 2)

        self.assertEqual(self.api.get(f"/api/clients/{self.other_client.id}/overview").status_code, 404)
        self.assertEqual(self.api.get(f"/api/projects/{self.other_project.id}/detail").status_code, 404)
        detail = self.api.get(f"/api/projects/{self.assigned_project.id}/detail")
        self.assertEqual(detail.status_code, 200)
        self.assertEqual([row["description"] for row in detail.data["data"]["activity"]], ["Project status updated"])
        self.assertEqual(self.api.get(f"/api/tasks/{self.assigned_task.id}").status_code, 200)
        self.assertEqual(self.api.get(f"/api/tasks/{self.private_task.id}").status_code, 404)

    def test_admin_can_assign_multiple_eligible_editors_and_unrelated_edits_preserve_them(self):
        self._as(self.admin_token)
        response = self.api.put(
            f"/api/clients/{self.other_client.id}",
            {"editorIds": [self.editor.id, self.other_editor.id]},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        self.assertCountEqual(response.data["data"]["client"]["editorIds"], [self.editor.id, self.other_editor.id])

        update = self.api.put(
            f"/api/clients/{self.other_client.id}",
            {"name": "Renamed client"},
            format="json",
        )
        self.assertEqual(update.status_code, 200)
        self.assertCountEqual(update.data["data"]["client"]["editorIds"], [self.editor.id, self.other_editor.id])

        invalid = self.api.put(
            f"/api/clients/{self.other_client.id}",
            {"editorIds": [self.unrelated_employee.id]},
            format="json",
        )
        self.assertEqual(invalid.status_code, 400)
        self.assertEqual(ClientEditorAssignment.objects.filter(client=self.other_client).count(), 2)

        removed = self.api.put(
            f"/api/clients/{self.other_client.id}",
            {"editorIds": []},
            format="json",
        )
        self.assertEqual(removed.status_code, 200)
        self.assertEqual(removed.data["data"]["client"]["editorIds"], [])

    def test_removing_assignment_revokes_project_and_client_access(self):
        Task.objects.filter(pk=self.assigned_task.id).update(assignee_id=self.other_editor.id)
        self._as(self.admin_token)
        removed = self.api.put(
            f"/api/clients/{self.assigned_client.id}",
            {"editorIds": []},
            format="json",
        )
        self.assertEqual(removed.status_code, 200)

        self._as(self.editor_token)
        self.assertEqual(self.api.get("/api/clients/assigned").data["data"]["clients"], [])
        self.assertEqual(self.api.get(f"/api/projects/{self.assigned_project.id}/detail").status_code, 404)

    def test_only_admin_can_fetch_eligible_editor_options(self):
        self._as(self.admin_token)
        response = self.api.get("/api/clients/editor-options")
        self.assertEqual(response.status_code, 200)
        self.assertCountEqual(
            [row["id"] for row in response.data["data"]["editors"]],
            [self.editor.id, self.other_editor.id],
        )

        self._as(self.editor_token)
        self.assertEqual(self.api.get("/api/clients/editor-options").status_code, 403)

    def test_both_video_department_names_qualify_but_other_departments_do_not(self):
        self._as(self.other_editor_token)
        self.assertEqual(self.api.get("/api/clients/assigned").status_code, 200)

        self._as(self.unrelated_employee_token)
        self.assertEqual(self.api.get("/api/clients/assigned").status_code, 403)
