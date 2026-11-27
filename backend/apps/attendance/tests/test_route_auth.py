from django.test import SimpleTestCase
from rest_framework.test import APIClient


class AttendanceRouteAuthTests(SimpleTestCase):
    def setUp(self):
        self.client = APIClient()

    def test_attendance_routes_require_authentication(self):
        cases = [
            ("get", "/api/attendance/me/today"), ("get", "/api/attendance/me"),
            ("get", "/api/attendance/daily"), ("get", "/api/attendance/monthly"),
            ("get", "/api/attendance/users/1"), ("get", "/api/attendance/sessions"),
            ("patch", "/api/attendance/sessions/1"),
        ]
        for method, path in cases:
            with self.subTest(method=method, path=path):
                response = getattr(self.client, method)(path, {}, format="json")
                self.assertEqual(response.status_code, 401)
