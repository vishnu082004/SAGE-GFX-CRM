from django.test import SimpleTestCase
from django.core.exceptions import ImproperlyConfigured
from rest_framework.test import APIClient
from unittest.mock import patch


class ApiEnvelopeTests(SimpleTestCase):
    def setUp(self):
        self.client = APIClient()

    def test_health_reports_api_and_database_status(self):
        with patch("apps.common.views.connection") as db:
            db.cursor.side_effect = ImproperlyConfigured("No database configured")
            response = self.client.get("/api/health", HTTP_HOST="localhost")
        self.assertEqual(response.status_code, 503, response.content)
        self.assertEqual(response.json()["status"], "degraded")
        self.assertEqual(response.json()["success"], False)
        self.assertEqual(response.json()["data"]["api"], "ok")
        self.assertEqual(response.json()["data"]["database"], "disconnected")

    def test_unknown_api_route_uses_json_error_envelope(self):
        response = self.client.get("/api/not-a-route", HTTP_HOST="localhost")
        self.assertEqual(response.status_code, 404)
        self.assertEqual(response.json()["success"], False)
        self.assertIsNone(response.json()["data"])
