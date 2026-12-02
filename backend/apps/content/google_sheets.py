"""Small Django adapter for the existing Apps Script JSON contract."""
import json
from urllib.error import HTTPError, URLError
from urllib.parse import urlparse
from urllib.request import Request, urlopen

from django.conf import settings
from rest_framework.exceptions import APIException


class SheetUnavailable(APIException):
    status_code = 503
    default_code = "SHEETS_UNAVAILABLE"
    default_detail = "Google Sheets integration is not configured."


def call_apps_script(action, **payload):
    url = settings.GOOGLE_APPS_SCRIPT_URL
    secret = settings.GOOGLE_APPS_SCRIPT_SECRET
    parsed = urlparse(url)
    if not url or not secret or parsed.scheme != "https" or parsed.netloc != "script.google.com" or not parsed.path.startswith("/macros/s/") or not parsed.path.endswith("/exec"):
        raise SheetUnavailable("Google Apps Script is not configured with a valid HTTPS /exec URL and shared secret.")
    body = json.dumps({"secret": secret, "action": action, **payload}).encode("utf-8")
    req = Request(url, data=body, headers={"Content-Type": "application/json"}, method="POST")
    try:
        with urlopen(req, timeout=50) as response:
            result = json.loads(response.read(2_000_001).decode("utf-8"))
    except (URLError, TimeoutError, json.JSONDecodeError, UnicodeDecodeError, ValueError):
        raise SheetUnavailable("Could not get a valid response from Google Apps Script. Check the deployment and try again.")
    except HTTPError:
        raise SheetUnavailable("Google Apps Script rejected the request. Check its deployment and access settings.")
    if not isinstance(result, dict) or result.get("ok") is not True:
        error = result.get("error") if isinstance(result, dict) else {}
        code = error.get("code", "SHEET_ERROR") if isinstance(error, dict) else "SHEET_ERROR"
        detail = error.get("message", "Google Apps Script reported an error.") if isinstance(error, dict) else "Google Apps Script reported an error."
        raise SheetUnavailable(f"{code}: {detail}")
    return result.get("data")
