from django.test import SimpleTestCase

from apps.departments.serializers import DepartmentCreateSerializer


class DepartmentSerializerTests(SimpleTestCase):
    def test_supported_department_is_trimmed(self):
        serializer = DepartmentCreateSerializer(data={"name": " SMM ", "description": " "})
        self.assertTrue(serializer.is_valid(), serializer.errors)
        self.assertEqual(serializer.validated_data["name"], "SMM")
        self.assertIsNone(serializer.validated_data["description"])

    def test_unknown_department_is_rejected(self):
        serializer = DepartmentCreateSerializer(data={"name": "Sales"})
        self.assertFalse(serializer.is_valid())
