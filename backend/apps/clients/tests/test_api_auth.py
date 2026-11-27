from rest_framework.test import APIClient
from django.test import SimpleTestCase


class ClientRouteAuthTests(SimpleTestCase):
    def setUp(self):
        self.client = APIClient()

    def test_client_read_routes_require_authentication(self):
        for path in ("/api/clients", "/api/clients/options", "/api/clients/1", "/api/clients/1/overview"):
            with self.subTest(path=path):
                response = self.client.get(path)
                self.assertEqual(response.status_code, 401)

    def test_client_write_routes_require_authentication(self):
        response = self.client.post("/api/clients", {"name": "Example"}, format="json")
        self.assertEqual(response.status_code, 401)

    def test_department_read_routes_require_authentication(self):
        for path in ("/api/departments", "/api/departments/1"):
            with self.subTest(path=path):
                response = self.client.get(path)
                self.assertEqual(response.status_code, 401)
