"""Django settings for the new, isolated Sage CRM database and API."""
import os
import re
import importlib.util
import sys
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlparse

from django.core.exceptions import ImproperlyConfigured
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(os.environ.get("DJANGO_ENV_FILE", BASE_DIR / ".env"))

DEBUG = os.environ.get("DJANGO_DEBUG", "false").lower() == "true"
RUNNING_TESTS = "test" in sys.argv
_raw_django_secret = os.environ.get("DJANGO_SECRET_KEY", "").strip()
_raw_jwt_secret = os.environ.get("JWT_SECRET", "").strip()
if not DEBUG and not RUNNING_TESTS:
    if not _raw_django_secret or len(_raw_django_secret) < 32:
        raise ImproperlyConfigured("DJANGO_SECRET_KEY must be set to at least 32 characters when DJANGO_DEBUG is false.")
    if not _raw_jwt_secret or len(_raw_jwt_secret) < 32:
        raise ImproperlyConfigured("JWT_SECRET must be set to at least 32 characters when DJANGO_DEBUG is false.")
SECRET_KEY = _raw_django_secret or _raw_jwt_secret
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
    "apps.leads",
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

HAS_SPECTACULAR = importlib.util.find_spec("drf_spectacular") is not None
if HAS_SPECTACULAR:
    INSTALLED_APPS.append("drf_spectacular")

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
    allow_prod_mysql = os.environ.get("ALLOW_PRODUCTION_MYSQL_DB", "false").lower() == "true"
    is_isolated_database = bool(
        re.search(r"(^|_)(dev|development|migration|test)(_|$)", database_name, re.IGNORECASE)
    )
    if database_name.lower() == "sage_crm" or (not is_isolated_database and not allow_prod_mysql):
        raise ImproperlyConfigured(
            "CRM_DATABASE_URL must point to an isolated database (for example sage_crm_dev, or set ALLOW_PRODUCTION_MYSQL_DB=true for a dedicated production DB); the legacy sage_crm database is protected"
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
elif not DEBUG and not RUNNING_TESTS:
    raise ImproperlyConfigured("CRM_DATABASE_URL must be configured when DJANGO_DEBUG is disabled; SQLite fallback is restricted to development and tests.")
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
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.IsAuthenticated"],
    "UNAUTHENTICATED_USER": None,
    "DEFAULT_THROTTLE_CLASSES": [],
    "URL_FORMAT_OVERRIDE": None,
    "EXCEPTION_HANDLER": "apps.common.exceptions.api_exception_handler",
}
if HAS_SPECTACULAR:
    REST_FRAMEWORK["DEFAULT_SCHEMA_CLASS"] = "drf_spectacular.openapi.AutoSchema"
    SPECTACULAR_SETTINGS = {
        "TITLE": "Sage GFX CRM API",
        "DESCRIPTION": "Authenticated API for the Sage GFX CRM frontend.",
        "VERSION": "1.0.0",
        "SERVE_INCLUDE_SCHEMA": False,
        "SERVE_PERMISSIONS": ["apps.authentication.permissions.IsAdminRole"],
    }

USE_X_FORWARDED_HOST = os.environ.get("TRUST_PROXY_HEADERS", "false").lower() == "true"
if not DEBUG and os.environ.get("ENABLE_HTTPS_SECURITY", "false").lower() == "true":
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
    SECURE_SSL_REDIRECT = True
    SECURE_HSTS_SECONDS = 31536000
    SECURE_HSTS_INCLUDE_SUBDOMAINS = True
    SECURE_HSTS_PRELOAD = True
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True
STATIC_ROOT = os.environ.get("DJANGO_STATIC_ROOT", str(BASE_DIR / "staticfiles"))

SECURE_CONTENT_TYPE_NOSNIFF = True
SECURE_REFERRER_POLICY = "no-referrer"
SECURE_CROSS_ORIGIN_OPENER_POLICY = "same-origin"
X_FRAME_OPTIONS = "DENY"
SESSION_COOKIE_HTTPONLY = True
CSRF_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = "Lax"
CSRF_COOKIE_SAMESITE = "Lax"
