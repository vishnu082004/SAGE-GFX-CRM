from rest_framework import serializers
from apps.users.serializers import PasswordField, UserEmailField, UserNameField, UsernameField


class LoginSerializer(serializers.Serializer):
    identifier = serializers.CharField(max_length=150, trim_whitespace=True, error_messages={"required": "Username or email is required", "blank": "Username or email is required", "max_length": "Username or email is too long"})
    password = serializers.CharField(max_length=200, trim_whitespace=False, write_only=True, error_messages={"required": "Password is required", "blank": "Password is required", "max_length": "Password is too long"})
    # `admin` remains accepted for existing API clients and keeps its legacy
    # meaning (either management role). The login page uses the precise options.
    accountType = serializers.ChoiceField(
        choices=(
            "admin",
            "super_admin",
            "department_manager",
            "smm_employee",
            "video_editing_employee",
            "employee",
        ),
        default="employee",
    )

    def validate_identifier(self, value):
        if not value:
            raise serializers.ValidationError("Username or email is required")
        return value

    def validate_password(self, value):
        if not value:
            raise serializers.ValidationError("Password is required")
        return value


class RefreshSerializer(serializers.Serializer):
    refreshToken = serializers.CharField(max_length=4096, trim_whitespace=True, write_only=True)


class CredentialSetupSerializer(serializers.Serializer):
    token = serializers.CharField(min_length=32, max_length=256, trim_whitespace=True)
    password = serializers.CharField(min_length=8, max_length=72, trim_whitespace=False, write_only=True)
    purpose = serializers.ChoiceField(choices=("invitation", "password_reset"))

    def validate_password(self, value):
        if len(value.encode("utf-8")) > 72:
            raise serializers.ValidationError("Password is too long (72 bytes at most)")
        if value.isdigit():
            raise serializers.ValidationError("Password cannot be purely numeric")
        return value


class EmployeeRegistrationSerializer(serializers.Serializer):
    name = UserNameField()
    username = UsernameField()
    email = UserEmailField()
    departmentId = serializers.IntegerField(min_value=1, max_value=2147483647, source="department_id")
    designation = serializers.CharField(max_length=100, trim_whitespace=True, required=False, allow_blank=True)
    password = PasswordField()
    confirmPassword = serializers.CharField(max_length=72, trim_whitespace=False, write_only=True)

    def validate(self, attrs):
        if attrs["password"] != attrs.pop("confirmPassword"):
            raise serializers.ValidationError({"confirmPassword": "Passwords do not match"})
        if len(attrs["password"].encode("utf-8")) > 72:
            raise serializers.ValidationError({"password": "Password is too long (72 bytes at most)"})
        return attrs
