from datetime import date
from types import SimpleNamespace

from django.db import IntegrityError, transaction
from django.test import TestCase
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied

from apps.common.models import Client, DailyChecklist, DailyChecklistItem, Department, Role, User
from apps.tasks.daily_smm import checklist_detail, list_clients, save_checklist


class DailySmmChecklistTests(TestCase):
    def setUp(self):
        now = timezone.now()
        self.department, _ = Department.objects.get_or_create(name="SMM", defaults={"created_at": now, "updated_at": now})
        self.role, _ = Role.objects.get_or_create(name="employee", defaults={"created_at": now, "updated_at": now})
        self.admin_role, _ = Role.objects.get_or_create(name="admin", defaults={"created_at": now, "updated_at": now})
        self.user = User.objects.create(
            name="SMM User", username="daily-smm-user", email="daily-smm@example.test",
            password_hash="x", role=self.role, department=self.department, status="active",
            registration_status="approved", created_at=now, updated_at=now,
        )
        self.admin = User.objects.create(
            name="Admin User", username="daily-smm-admin", email="daily-smm-admin@example.test",
            password_hash="x", role=self.admin_role, status="active",
            registration_status="approved", created_at=now, updated_at=now,
        )
        self.actor = SimpleNamespace(id=self.user.id, profile={"role": {"name": "employee"}, "department": {"name": "SMM"}})
        self.admin_actor = SimpleNamespace(id=self.admin.id, profile={"role": {"name": "admin"}, "department": None})
        self.first = Client.objects.create(name="Daily Client A", status="active", created_at=now, updated_at=now)
        self.second = Client.objects.create(name="Daily Client B", status="active", created_at=now, updated_at=now)

    def test_date_and_client_checklists_are_separate_and_progress_updates(self):
        first = checklist_detail(self.first.id, self.actor, "2026-12-04")
        self.assertEqual(len(first["activities"]), 5)
        self.assertEqual(first["totalItems"], 15)
        changes = [
            {"activity_key": activity["key"], "item_key": item["key"], "is_completed": activity["key"] == "preparation" and item["key"] == "captions"}
            for activity in first["activities"] for item in activity["items"]
        ]
        saved = save_checklist(self.first.id, date(2026, 12, 4), changes, self.actor)
        self.assertEqual(saved["completedActivities"], 0)
        self.assertEqual(saved["completedItems"], 1)
        self.assertEqual(saved["progress"], 0)
        self.assertEqual(saved["activities"][0]["status"], "in_progress")

        other_client = checklist_detail(self.second.id, self.actor, "2026-12-04")
        other_date = checklist_detail(self.first.id, self.actor, "2026-12-05")
        self.assertEqual(other_client["completedItems"], 0)
        self.assertEqual(other_date["completedItems"], 0)
        self.assertEqual(DailyChecklist.objects.count(), 3)
        self.assertEqual(DailyChecklistItem.objects.count(), 45)

    def test_client_card_progress_uses_saved_daily_checklist_and_admin_reads_same_record(self):
        record = checklist_detail(self.first.id, self.actor, "2026-12-04")
        changes = [
            {"activity_key": activity["key"], "item_key": item["key"], "is_completed": activity["key"] == "preparation"}
            for activity in record["activities"] for item in activity["items"]
        ]
        save_checklist(self.first.id, "2026-12-04", changes, self.actor)
        result = list_clients(self.actor, "2026-12-04")
        card = next(row for row in result["clients"] if row["id"] == self.first.id)
        self.assertEqual(card["completedActivities"], 1)
        self.assertEqual(card["progress"], 20)

        admin_view = checklist_detail(self.first.id, self.admin_actor, "2026-12-04")
        self.assertEqual(admin_view["completedActivities"], 1)
        self.assertEqual(admin_view["completedItems"], 3)

    def test_duplicate_client_date_is_blocked_by_database_constraint(self):
        checklist_detail(self.first.id, self.actor, "2026-12-04")
        with self.assertRaises(IntegrityError), transaction.atomic():
            DailyChecklist.objects.create(client=self.first, checklist_date=date(2026, 12, 4))

    def test_non_smm_employee_cannot_access_daily_checklists(self):
        other_department, _ = Department.objects.get_or_create(name="Video Editing", defaults={"created_at": timezone.now(), "updated_at": timezone.now()})
        self.actor.profile["department"]["name"] = other_department.name
        with self.assertRaises(PermissionDenied):
            list_clients(self.actor, "2026-12-04")
