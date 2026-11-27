from django.test import SimpleTestCase

from apps.projects.serializers import ProjectCreateSerializer, ProjectUpdateSerializer


class ProjectSerializerTests(SimpleTestCase):
    def test_camel_case_payload_maps_to_python_fields(self):
        serializer = ProjectCreateSerializer(data={"name": " Website refresh ", "clientId": "7", "departmentId": ""})
        self.assertTrue(serializer.is_valid(), serializer.errors)
        self.assertEqual(serializer.validated_data["client_id"], 7)
        self.assertIsNone(serializer.validated_data["department_id"])

    def test_empty_update_is_rejected(self):
        serializer = ProjectUpdateSerializer(data={})
        self.assertFalse(serializer.is_valid())
