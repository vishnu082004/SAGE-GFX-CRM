from django.apps import apps
from django.test import SimpleTestCase, TestCase
from rest_framework.test import APIClient


class CrmModelSchemaTests(SimpleTestCase):
    def test_all_crm_tables_are_django_managed(self):
        expected = {
            "Role": "roles",
            "Department": "departments",
            "User": "users",
            "AccountCredentialToken": "account_credential_tokens",
            "Attendance": "attendance",
            "Client": "clients",
            "Lead": "leads",
            "LeadProposal": "lead_proposals",
            "Service": "services",
            "ClientService": "client_services",
            "Project": "projects",
            "ProjectMember": "project_members",
            "ProjectMilestone": "project_milestones",
            "Task": "tasks",
            "TaskComment": "task_comments",
            "TaskHistory": "task_history",
            "Content": "content",
            "ContentHistory": "content_history",
            "ClientApproval": "client_approvals",
            "ClientApprovalEvent": "client_approval_events",
            "Revision": "revisions",
            "Communication": "communications",
            "Notification": "notifications",
            "ActivityLog": "activity_logs",
            "ContentWorkspace": "content_workspaces",
            "DailyChecklist": "daily_smm_checklists",
            "DailyChecklistItem": "daily_smm_checklist_items",
        }
        registered = {model.__name__: model for model in apps.get_app_config("common").get_models()}
        self.assertEqual(set(expected) - set(registered), set())
        for model_name, table_name in expected.items():
            with self.subTest(model=model_name):
                model = registered[model_name]
                self.assertEqual(model._meta.db_table, table_name)
                self.assertTrue(model._meta.managed)


class DatabaseHealthTests(TestCase):
    def test_root_path_returns_api_entrypoint_instead_of_debug_404(self):
        response = APIClient().get("/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["health"], "/api/health")

    def test_health_api_reports_database_connection_without_details(self):
        response = APIClient().get("/api/health")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["data"]["database"], "connected")
        self.assertEqual(response.data["service"], "django")
        self.assertNotIn("host", response.data)
        self.assertNotIn("database_name", response.data)
