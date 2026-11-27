from django.test import SimpleTestCase
from rest_framework.test import APIClient


class ProjectRouteAuthTests(SimpleTestCase):
    def setUp(self):
        self.client = APIClient()

    def test_project_routes_require_authentication(self):
        cases = [
            ("get", "/api/projects"), ("get", "/api/projects/options"),
            ("get", "/api/projects/1"), ("get", "/api/projects/1/detail"),
            ("post", "/api/projects"), ("put", "/api/projects/1"),
            ("put", "/api/projects/1/members"), ("delete", "/api/projects/1"),
        ]
        for method, path in cases:
            with self.subTest(method=method, path=path):
                response = getattr(self.client, method)(path, {}, format="json")
                self.assertEqual(response.status_code, 401)
