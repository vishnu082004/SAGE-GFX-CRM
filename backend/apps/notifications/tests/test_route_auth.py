from django.test import SimpleTestCase
from rest_framework.test import APIClient


class NotificationRouteAuthTests(SimpleTestCase):
    def setUp(self):
        self.client = APIClient()

    def test_notification_routes_require_authentication(self):
        cases = [("get", "/api/notifications"), ("get", "/api/notifications/unread-count"), ("patch", "/api/notifications/read-all"), ("patch", "/api/notifications/1/read"), ("patch", "/api/notifications/1/unread")]
        for method, path in cases:
            with self.subTest(method=method, path=path):
                response = getattr(self.client, method)(path, {}, format="json")
                self.assertEqual(response.status_code, 401)
