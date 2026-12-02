from django.test import TestCase
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied

from apps.authentication.services import LegacyUser
from apps.common.models import Department, Role, Task, User
from apps.tasks.services import assign_task, create_task


class DepartmentManagerTaskScopeTests(TestCase):
    def setUp(self):
        now = timezone.now()
        self.seo = Department.objects.create(name="SEO", created_at=now, updated_at=now)
        self.smm = Department.objects.create(name="SMM", created_at=now, updated_at=now)
        manager_role = Role.objects.create(name="department_manager", created_at=now, updated_at=now)
        employee_role = Role.objects.create(name="employee", created_at=now, updated_at=now)
        self.manager_user = User.objects.create(name="SEO Manager", username="seo-manager", email="manager@example.test", password_hash="x", role=manager_role, department=self.seo, created_at=now, updated_at=now)
        self.seo_employee = User.objects.create(name="SEO Member", username="seo-member", email="seo@example.test", password_hash="x", role=employee_role, department=self.seo, created_at=now, updated_at=now)
        self.smm_employee = User.objects.create(name="SMM Member", username="smm-member", email="smm@example.test", password_hash="x", role=employee_role, department=self.smm, created_at=now, updated_at=now)
        self.manager = LegacyUser({"id": self.manager_user.id, "name": self.manager_user.name, "role": {"id": manager_role.id, "name": "department_manager"}, "department": {"id": self.seo.id, "name": "SEO"}})
        self.task = Task.objects.create(title="SEO audit", department=self.seo, assignee=self.seo_employee, created_by=self.manager_user, created_at=now, updated_at=now)

    def test_manager_can_create_and_assign_within_department(self):
        created = create_task({"title": "Keyword research", "department_id": self.seo.id, "assignee_id": self.seo_employee.id}, self.manager)
        assigned = assign_task(self.task.id, self.seo_employee.id, self.manager)
        self.assertEqual(created.department_id, self.seo.id)
        self.assertEqual(assigned.assignee_id, self.seo_employee.id)

    def test_manager_cannot_assign_or_create_outside_department(self):
        with self.assertRaises(PermissionDenied):
            assign_task(self.task.id, self.smm_employee.id, self.manager)
        with self.assertRaises(PermissionDenied):
            create_task({"title": "Social post", "department_id": self.smm.id, "assignee_id": self.smm_employee.id}, self.manager)
