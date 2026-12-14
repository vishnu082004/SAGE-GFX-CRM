from django.test import SimpleTestCase, TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from apps.authentication.services import _token
from apps.clients.serializers import ClientCreateSerializer
from apps.common.models import Attendance, Department, Role, Service, User


class ClientSerializerTests(SimpleTestCase):
    def test_client_fields_normalize_like_existing_api(self):
        serializer = ClientCreateSerializer(data={"name": " Acme ", "email": " TEAM@EXAMPLE.COM ", "phone": "", "address": " "})
        self.assertTrue(serializer.is_valid(), serializer.errors)
        self.assertEqual(serializer.validated_data["name"], "Acme")
        self.assertEqual(serializer.validated_data["email"], "team@example.com")
        self.assertIsNone(serializer.validated_data["phone"])
        self.assertIsNone(serializer.validated_data["address"])

    def test_invalid_phone_is_rejected(self):
        serializer = ClientCreateSerializer(data={"name": "Acme", "phone": "123-evil"})
        self.assertFalse(serializer.is_valid())


class ClientCreateEndpointTests(TestCase):
    def test_admin_can_create_client_with_status_and_services(self):
        now = timezone.now()
        today = timezone.localdate()
        admin_role, _ = Role.objects.get_or_create(name="admin", defaults={"created_at": now, "updated_at": now})
        smm, _ = Department.objects.get_or_create(name="SMM", defaults={"created_at": now, "updated_at": now})
        seo, _ = Department.objects.get_or_create(name="SEO", defaults={"created_at": now, "updated_at": now})
        s1 = Service.objects.create(name="Social Media Management", department=smm, created_at=now, updated_at=now)
        s2 = Service.objects.create(name="SEO Optimization", department=seo, created_at=now, updated_at=now)
        admin = User.objects.create(
            name="Admin", username="client-admin", email="client-admin@example.test",
            password_hash="x", role=admin_role, status="active", registration_status="approved",
            created_at=now, updated_at=now,
        )
        sess = Attendance.objects.create(user=admin, login_at=now, session_status="open", work_date=today, created_at=now, updated_at=now)

        api = APIClient()
        api.credentials(HTTP_AUTHORIZATION=f"Bearer {_token({'id': admin.id, 'username': admin.username, 'role': {'name': 'admin'}}, sess.id)}")
        res = api.post("/api/clients", {
            "name": "client 1",
            "email": "client@gmail.com",
            "contactPerson": "seo",
            "status": "active",
            "phone": "52145864583",
            "serviceIds": [s1.id, s2.id],
        }, format="json")
        self.assertEqual(res.status_code, 201, res.content)
        self.assertEqual(res.data["data"]["client"]["name"], "client 1")
        self.assertEqual(res.data["data"]["client"]["status"], "active")
        self.assertEqual(len(res.data["data"]["client"]["services"]), 2)
