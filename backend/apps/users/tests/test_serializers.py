from django.test import SimpleTestCase
from rest_framework.exceptions import ValidationError

from apps.users.serializers import PasswordField, ProfileImageField, UserListQuerySerializer


class UserSerializerTests(SimpleTestCase):
    def test_password_bcrypt_byte_limit_is_enforced(self):
        serializer = PasswordField()
        with self.assertRaises(ValidationError):
            serializer.run_validation("\u00e9" * 40)

    def test_profile_image_rejects_executable_schemes(self):
        serializer = ProfileImageField()
        with self.assertRaises(ValidationError):
            serializer.run_validation("javascript:alert(1)")

    def test_no_department_filter_is_preserved(self):
        serializer = UserListQuerySerializer(data={"departmentId": "none"})
        self.assertTrue(serializer.is_valid(), serializer.errors)
        self.assertIn("department_id", serializer.validated_data)
        self.assertIsNone(serializer.validated_data["department_id"])
