from django.test import SimpleTestCase
from rest_framework.test import APIClient


class SearchRouteAuthTests(SimpleTestCase):
    def setUp(self):
        self.client = APIClient()

    def test_search_requires_authentication(self):
        self.assertEqual(self.client.get("/api/search", {"q": "ab"}).status_code, 401)
