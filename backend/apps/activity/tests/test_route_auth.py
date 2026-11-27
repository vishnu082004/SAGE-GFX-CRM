from django.test import SimpleTestCase
from rest_framework.test import APIClient


class ActivityRouteAuthTests(SimpleTestCase):
    def setUp(self):
        self.client = APIClient()

    def test_activity_routes_require_authentication(self):
        for path in ("/api/activity-logs", "/api/activity-logs/options", "/api/activity-logs/1"):
            with self.subTest(path=path):
                self.assertEqual(self.client.get(path).status_code, 401)
