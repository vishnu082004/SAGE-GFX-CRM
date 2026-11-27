from django.apps import AppConfig
from django.conf import settings
from django.core.exceptions import ImproperlyConfigured


class AuthenticationConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "apps.authentication"

    def ready(self):
        import os

        secret = os.environ.get("JWT_SECRET", "")
        invalid = not secret or "replace_with" in secret.lower() or len(secret) < 32
        if invalid and not settings.DEBUG:
            raise ImproperlyConfigured("Set JWT_SECRET to a non-placeholder value of at least 32 characters before starting Django.")
