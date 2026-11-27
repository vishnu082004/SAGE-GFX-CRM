from django.test import SimpleTestCase
from rest_framework.test import APIClient


class DashboardRouteAuthTests(SimpleTestCase):
    def setUp(self):
        self.client = APIClient()

    def test_dashboard_routes_require_authentication(self):
        for path in ("/api/dashboard/me", "/api/dashboard/admin"):
            with self.subTest(path=path):
                self.assertEqual(self.client.get(path).status_code, 401)
