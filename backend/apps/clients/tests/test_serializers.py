from django.test import SimpleTestCase

from apps.clients.serializers import ClientCreateSerializer


class ClientSerializerTests(SimpleTestCase):
    def test_client_fields_normalize_like_existing_api(self):
        serializer = ClientCreateSerializer(data={"name": " Acme ", "email": " TEAM@EXAMPLE.COM ", "phone": "", "address": " "})
        self.assertTrue(serializer.is_valid(), serializer.errors)
        self.assertEqual(serializer.validated_data["name"], "Acme")
        self.assertEqual(serializer.validated_data["email"], "team@example.com")
        self.assertIsNone(serializer.validated_data["phone"])
        self.assertIsNone(serializer.validated_data["address"])

    def test_invalid_phone_is_rejected(self):
        serializer = ClientCreateSerializer(data={"name": "Acme", "phone": "123-evil"})
        self.assertFalse(serializer.is_valid())
