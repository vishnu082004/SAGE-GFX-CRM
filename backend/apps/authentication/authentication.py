from rest_framework.authentication import BaseAuthentication
from rest_framework.exceptions import AuthenticationFailed

from .services import resolve_token


class LegacyJWTAuthentication(BaseAuthentication):
    """Validates the CRM's existing HS256 bearer token and open attendance sid."""

    def authenticate_header(self, request):
        # DRF otherwise reports 403 for unauthenticated requests when a custom
        # authenticator does not provide a challenge; Express returns 401.
        return "Bearer"

    def authenticate(self, request):
        header = request.headers.get("Authorization", "")
        parts = header.split()
        if not parts:
            return None
        if len(parts) != 2 or parts[0].lower() != "bearer":
            raise AuthenticationFailed("Invalid authentication token", code="TOKEN_INVALID")
        return resolve_token(parts[1], request), parts[1]
