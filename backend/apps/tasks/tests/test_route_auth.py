from django.test import SimpleTestCase
from rest_framework.test import APIClient


class TaskRouteAuthTests(SimpleTestCase):
    def setUp(self):
        self.client = APIClient()

    def test_task_routes_require_authentication(self):
        cases = [
            ("get", "/api/tasks"), ("post", "/api/tasks"),
            ("get", "/api/tasks/1"), ("put", "/api/tasks/1"),
            ("delete", "/api/tasks/1"), ("get", "/api/tasks/1/comments"),
            ("post", "/api/tasks/1/comments"), ("get", "/api/tasks/1/history"),
            ("patch", "/api/tasks/1/status"), ("patch", "/api/tasks/1/priority"),
            ("patch", "/api/tasks/1/assign"),
        ]
        for method, path in cases:
            with self.subTest(method=method, path=path):
                response = getattr(self.client, method)(path, {}, format="json")
                self.assertEqual(response.status_code, 401)
