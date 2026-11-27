from django.test import SimpleTestCase
from rest_framework.test import APIClient


class CommunicationRouteAuthTests(SimpleTestCase):
    def setUp(self):
        self.client = APIClient()

    def test_communication_routes_require_authentication(self):
        cases = [("get", "/api/communications"), ("post", "/api/communications"), ("get", "/api/communications/1"), ("put", "/api/communications/1")]
        for method, path in cases:
            with self.subTest(method=method, path=path):
                response = getattr(self.client, method)(path, {}, format="json")
                self.assertEqual(response.status_code, 401)
