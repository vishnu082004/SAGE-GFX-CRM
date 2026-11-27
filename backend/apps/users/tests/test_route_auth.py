from django.test import SimpleTestCase
from rest_framework.test import APIClient


class UserRouteAuthTests(SimpleTestCase):
    def setUp(self):
        self.client = APIClient()

    def test_employee_management_routes_require_authentication(self):
        cases = [
            ("get", "/api/users"), ("get", "/api/users/roles"),
            ("get", "/api/users/options"), ("get", "/api/users/1"),
            ("post", "/api/users"), ("put", "/api/users/1"),
            ("patch", "/api/users/1/status"), ("post", "/api/users/1/password-reset"),
        ]
        for method, path in cases:
            with self.subTest(method=method, path=path):
                response = getattr(self.client, method)(path, {}, format="json")
                self.assertEqual(response.status_code, 401)

    def test_credential_setup_remains_public_but_validated(self):
        response = self.client.post("/api/auth/credential-setup", {}, format="json")
        self.assertEqual(response.status_code, 400)
