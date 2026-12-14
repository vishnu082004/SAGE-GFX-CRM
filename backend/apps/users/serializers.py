import re

from django.core.validators import EmailValidator
from rest_framework import serializers

from apps.common.serializers import EnumField, OptionalDateField, OptionalTextField, PagingQuerySerializer, PositiveIdField, UpdateFieldsSerializer

USER_STATUSES = ("active", "inactive")
CREDENTIAL_PURPOSES = ("invitation", "password_reset")


class UserNameField(serializers.CharField):
    default_error_messages = {"required": "Name is required", "blank": "Name is required", "min_length": "Name must be at least 2 characters", "max_length": "Name must be at most 100 characters"}

    def __init__(self, **kwargs):
        super().__init__(min_length=2, max_length=100, trim_whitespace=True, **kwargs)


class UsernameField(serializers.CharField):
    default_error_messages = {"required": "Username is required", "blank": "Username is required", "min_length": "Username must be at least 3 characters", "max_length": "Username must be at most 50 characters", "invalid": "Username may only contain letters, numbers, dots, underscores and hyphens"}

    def __init__(self, **kwargs):
        super().__init__(min_length=3, max_length=50, trim_whitespace=True, **kwargs)

    def to_internal_value(self, data):
        value = super().to_internal_value(data)
        if not re.fullmatch(r"[a-zA-Z0-9._-]+", value):
            self.fail("invalid")
        return value


class UserEmailField(serializers.EmailField):
    default_error_messages = {"required": "Email is required", "blank": "Email is required", "invalid": "Enter a valid email address", "max_length": "Email must be at most 150 characters"}

    def __init__(self, **kwargs):
        super().__init__(max_length=150, trim_whitespace=True, validators=[EmailValidator(message="Enter a valid email address")], **kwargs)

    def to_internal_value(self, data):
        return super().to_internal_value(data).lower()


class PasswordField(serializers.CharField):
    default_error_messages = {"required": "Password is required", "blank": "Password is required", "min_length": "Password must be at least 8 characters", "max_length": "Password must be at most 72 characters", "bytes": "Password is too long (72 bytes at most)", "numeric": "Password cannot be purely numeric"}

    def __init__(self, **kwargs):
        super().__init__(min_length=8, max_length=72, trim_whitespace=False, write_only=True, **kwargs)

    def run_validation(self, data=serializers.empty):
        value = super().run_validation(data)
        if len(value.encode("utf-8")) > 72:
            self.fail("bytes")
        if value.isdigit():
            self.fail("numeric")
        return value


class UserMobileField(serializers.CharField):
    default_error_messages = {"invalid": "Mobile may only contain digits and + ( ) - characters", "max_length": "Mobile must be at most 20 characters"}

    def __init__(self, **kwargs):
        super().__init__(max_length=20, trim_whitespace=True, required=False, allow_null=True, allow_blank=True, **kwargs)

    def to_internal_value(self, data):
        value = super().to_internal_value(data)
        if value == "":
            return None
        if not re.fullmatch(r"[0-9+()\s-]*", value):
            self.fail("invalid")
        return value

    def run_validation(self, data=serializers.empty):
        if isinstance(data, str) and data.strip() == "":
            return None
        return super().run_validation(data)


class ProfileImageField(serializers.CharField):
    default_error_messages = {"invalid": "Profile image must be an http(s) URL or a path starting with /", "max_length": "Profile image path must be at most 255 characters"}

    def __init__(self, **kwargs):
        super().__init__(max_length=255, trim_whitespace=True, required=False, allow_null=True, allow_blank=True, **kwargs)

    def to_internal_value(self, data):
        value = super().to_internal_value(data)
        if value == "":
            return None
        if not (value.startswith("/") or re.match(r"^https?://", value, flags=re.IGNORECASE)):
            self.fail("invalid")
        return value

    def run_validation(self, data=serializers.empty):
        if isinstance(data, str) and data.strip() == "":
            return None
        return super().run_validation(data)


class UserCommonFieldsSerializer(serializers.Serializer):
    departmentId = serializers.IntegerField(min_value=1, max_value=2147483647, required=False, allow_null=True, source="department_id")
    mobile = UserMobileField()
    designation = OptionalTextField(max_length=100, label="Designation")
    employeeCode = OptionalTextField(max_length=20, label="Employee code", source="employee_code")
    profileImage = ProfileImageField(source="profile_image")
    joiningDate = OptionalDateField(label="Joining date", source="joining_date")
    status = EnumField(values=USER_STATUSES, label="Status", required=False)


class UserCreateSerializer(UserCommonFieldsSerializer):
    name = UserNameField()
    username = UsernameField()
    email = UserEmailField()
    password = PasswordField()
    roleId = PositiveIdField(label="Role", source="role_id")


class UserInviteSerializer(UserCommonFieldsSerializer):
    name = UserNameField()
    email = UserEmailField()
    roleId = PositiveIdField(label="Role", source="role_id")


class CredentialSetupSerializer(serializers.Serializer):
    token = serializers.CharField(min_length=32, max_length=256, trim_whitespace=True)
    password = PasswordField()
    purpose = EnumField(values=CREDENTIAL_PURPOSES, label="Purpose")


class UserUpdateSerializer(UserCommonFieldsSerializer, UpdateFieldsSerializer):
    name = UserNameField(required=False)
    username = UsernameField(required=False)
    email = UserEmailField(required=False)
    roleId = PositiveIdField(label="Role", required=False, source="role_id")


class UserStatusSerializer(serializers.Serializer):
    status = EnumField(values=USER_STATUSES, label="Status")


class RegistrationDecisionSerializer(serializers.Serializer):
    decision = serializers.ChoiceField(choices=("approve", "reject"))


class UserListQuerySerializer(PagingQuerySerializer):
    search = serializers.CharField(max_length=100, trim_whitespace=True, required=False)
    departmentId = serializers.CharField(required=False, source="department_id")
    roleId = PositiveIdField(required=False, source="role_id")
    status = EnumField(values=USER_STATUSES, label="Status", required=False)
    sortBy = serializers.CharField(max_length=30, trim_whitespace=True, required=False, source="sort_by")
    sortDir = serializers.ChoiceField(choices=("asc", "desc"), required=False, source="sort_dir")

    def validate_departmentId(self, value):
        if value == "none":
            return None
        try:
            identifier = int(value)
        except (TypeError, ValueError):
            raise serializers.ValidationError("departmentId must be a positive id or 'none'")
        if identifier < 1 or identifier > 2147483647:
            raise serializers.ValidationError("Invalid id")
        return identifier
