"""Django settings for the new, isolated Sage CRM database and API."""
import os
import re
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlparse

from django.core.exceptions import ImproperlyConfigured
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(os.environ.get("DJANGO_ENV_FILE", BASE_DIR / ".env"))

SECRET_KEY = os.environ.get("DJANGO_SECRET_KEY") or os.environ.get("JWT_SECRET", "")
DEBUG = os.environ.get("DJANGO_DEBUG", "false").lower() == "true"
ALLOWED_HOSTS = [host.strip() for host in os.environ.get("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1").split(",") if host.strip()]

INSTALLED_APPS = [
    "django.contrib.contenttypes",
    "django.contrib.staticfiles",
    "rest_framework",
    "corsheaders",
    "apps.common",
    "apps.authentication",
    "apps.users",
    "apps.departments",
    "apps.clients",
    "apps.projects",
    "apps.tasks",
    "apps.attendance",
    "apps.content",
    "apps.communications",
    "apps.notifications",
    "apps.activity",
    "apps.dashboard",
    "apps.reports",
    "apps.search",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django.middleware.common.CommonMiddleware",
    "apps.common.middleware.ApiNoStoreMiddleware",
]

ROOT_URLCONF = "config.urls"
TEMPLATES = []
WSGI_APPLICATION = "config.wsgi.application"
ASGI_APPLICATION = "config.asgi.application"


def mysql_database(url):
    parsed = urlparse(url)
    if parsed.scheme not in ("mysql", "mysql2"):
        raise ImproperlyConfigured("DATABASE_URL must use the mysql:// scheme")
    query = parse_qs(parsed.query)
    database_name = unquote(parsed.path.lstrip("/"))
    host = parsed.hostname or "localhost"
    is_isolated_database = bool(
        re.search(r"(^|_)(dev|development|migration|test)(_|$)", database_name, re.IGNORECASE)
    )
    if database_name.lower() == "sage_crm" or not is_isolated_database:
        raise ImproperlyConfigured(
            "CRM_DATABASE_URL must point to a new isolated database (for example sage_crm_dev); the existing sage_crm database is protected"
        )
    return {
        "ENGINE": "django.db.backends.mysql",
        "NAME": database_name,
        "USER": unquote(parsed.username or ""),
        "PASSWORD": unquote(parsed.password or ""),
        "HOST": host,
        "PORT": str(parsed.port or 3306),
        "OPTIONS": {"charset": query.get("charset", ["utf8mb4"])[0]},
        "CONN_MAX_AGE": 60,
    }


CRM_DATABASE_URL = os.environ.get("CRM_DATABASE_URL", "").strip()
GOOGLE_APPS_SCRIPT_URL = os.environ.get("GOOGLE_APPS_SCRIPT_URL", "").strip()
GOOGLE_APPS_SCRIPT_SECRET = os.environ.get("GOOGLE_APPS_SCRIPT_SECRET", "")
if CRM_DATABASE_URL:
    DATABASES = {"default": mysql_database(CRM_DATABASE_URL)}
else:
    # A fresh, local database makes first run self-contained. This path is
    # separate from DATABASE_URL, which may still refer to the legacy CRM.
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.sqlite3",
            "NAME": BASE_DIR / "sage_crm_dev.sqlite3",
            "OPTIONS": {"timeout": 20},
        }
    }

LANGUAGE_CODE = "en-us"
TIME_ZONE = os.environ.get("BUSINESS_TIMEZONE", "Asia/Kolkata")
USE_I18N = True
USE_TZ = True
STATIC_URL = "static/"
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

cors_origins = [os.environ.get("FRONTEND_URL", "http://localhost:5173")]
cors_origins.extend(os.environ.get("CORS_ORIGINS", "").split(","))
CORS_ALLOWED_ORIGINS = [origin.strip().rstrip("/") for origin in cors_origins if origin.strip()]
CORS_ALLOW_CREDENTIALS = False
CORS_ALLOW_METHODS = ["DELETE", "GET", "OPTIONS", "PATCH", "POST", "PUT"]
CORS_ALLOW_HEADERS = ["accept", "authorization", "content-type", "origin", "user-agent", "x-csrftoken", "x-requested-with"]
CORS_EXPOSE_HEADERS = ["Content-Disposition"]
CORS_URLS_REGEX = r"^/api/.*$"

REST_FRAMEWORK = {
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
    "DEFAULT_PARSER_CLASSES": ["rest_framework.parsers.JSONParser", "rest_framework.parsers.FormParser", "rest_framework.parsers.MultiPartParser"],
    "DEFAULT_AUTHENTICATION_CLASSES": ["apps.authentication.authentication.LegacyJWTAuthentication"],
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.AllowAny"],
    "UNAUTHENTICATED_USER": None,
    "DEFAULT_THROTTLE_CLASSES": [],
    "EXCEPTION_HANDLER": "apps.common.exceptions.api_exception_handler",
}

if not DEBUG:
    SECURE_CONTENT_TYPE_NOSNIFF = True
    SECURE_REFERRER_POLICY = "no-referrer"
    X_FRAME_OPTIONS = "DENY"
