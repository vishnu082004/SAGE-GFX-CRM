import axios from 'axios';

const TOKEN_KEY = 'sage_crm_token';
const REFRESH_TOKEN_KEY = 'sage_crm_refresh_token';
export const SESSION_REFRESHED = 'sage:session-refreshed';

/**
 * The token lives in localStorage so a refresh keeps the session. That makes it
 * readable by any script running on this origin (the standard XSS trade-off of
 * this approach) — the mitigations that matter are the short token lifetime and
 * the fact that the backend re-checks role and active status on every request,
 * so a stolen token cannot be escalated.
 */
export function getToken() {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function getRefreshToken() {
  try {
    return localStorage.getItem(REFRESH_TOKEN_KEY);
  } catch {
    return null;
  }
}

/** Reads expiry for client-side session cleanup; the backend remains authoritative. */
export function getTokenExpiry(token = getToken()) {
  try {
    const payloadPart = token?.split('.')[1];
    if (!payloadPart) return null;
    const base64 = payloadPart
      .replace(/-/g, '+')
      .replace(/_/g, '/')
      .padEnd(Math.ceil(payloadPart.length / 4) * 4, '=');
    const payload = JSON.parse(atob(base64));
    return Number.isFinite(payload.exp) ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}

export function setToken(token, refreshToken) {
  try {
    if (token) {
      localStorage.setItem(TOKEN_KEY, token);
      if (refreshToken) localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
      if (typeof window !== 'undefined')
        window.dispatchEvent(new Event(SESSION_REFRESHED));
    } else {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(REFRESH_TOKEN_KEY);
    }
  } catch {
    /* storage unavailable (private mode) — session simply won't survive reload */
  }
}

function normalizeApiBase(value) {
  const base =
    String(value || '/api')
      .trim()
      .replace(/\/+$/, '') || '/api';
  const path = base.split(/[?#]/, 1)[0];
  if (/(^|\/)api$/i.test(path)) return base;
  return `${base}/api`;
}

export const API_BASE_URL = normalizeApiBase(
  import.meta.env?.VITE_API_BASE_URL
);

const api = axios.create({
  baseURL: API_BASE_URL.replace(/\/$/, ''),
  timeout: 15000,
});

// Attach the bearer token to authenticated requests (never attach an expired token to auth endpoints).
api.interceptors.request.use((config) => {
  const url = String(config.url || '');
  const isPublicAuth = [
    '/auth/login',
    '/auth/refresh',
    '/auth/register',
    '/auth/credential-setup',
  ].some((p) => url.includes(p));
  const token = getToken();
  if (token && !isPublicAuth) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

/**
 * Callback installed by AuthContext, so a rejected token can clear the session
 * without this module importing React.
 */
let onUnauthorized = null;
let refreshRequest = null;
export function setUnauthorizedHandler(fn) {
  onUnauthorized = fn;
}

api.interceptors.response.use(
  (res) => res,
  async (error) => {
    const status = error.response?.status;
    const request = error.config;
    const requestUrl = request?.url || '';
    const isLoginCall = requestUrl.includes('/auth/login');
    const isRefreshCall = requestUrl.includes('/auth/refresh');

    if (
      status === 401 &&
      !isLoginCall &&
      !isRefreshCall &&
      request &&
      !request._retried &&
      getRefreshToken()
    ) {
      request._retried = true;
      try {
        if (!refreshRequest) {
          refreshRequest = api
            .post(
              '/auth/refresh',
              { refreshToken: getRefreshToken() },
              { headers: { Authorization: '' } }
            )
            .then((response) => {
              const result = response.data.data;
              setToken(result.token, result.refreshToken);
              return result.token;
            })
            .finally(() => {
              refreshRequest = null;
            });
        }
        const freshToken = await refreshRequest;
        request.headers = {
          ...request.headers,
          Authorization: `Bearer ${freshToken}`,
        };
        return api(request);
      } catch (refreshError) {
        if (onUnauthorized) onUnauthorized();
        return Promise.reject(refreshError);
      }
    }

    // A 401 on any call other than login means the session is gone (expired or
    // revoked) — drop it rather than leaving the UI in a half-logged-in state.
    if (status === 401 && !isLoginCall && !isRefreshCall && onUnauthorized) {
      onUnauthorized();
    }

    return Promise.reject(error);
  }
);

/** Pulls the API's { message } envelope out of an Axios error. */
export function apiErrorMessage(error, fallback = 'Something went wrong') {
  const responseData = error?.response?.data;
  const firstValidationMessage = (details) => {
    if (typeof details === 'string') return details;
    if (Array.isArray(details)) {
      for (const detail of details) {
        const message = firstValidationMessage(detail);
        if (message) return message;
      }
    } else if (details && typeof details === 'object') {
      for (const [field, detail] of Object.entries(details)) {
        const message = firstValidationMessage(detail);
        if (message) {
          if (field === 'non_field_errors') return message;
          const fieldLabel = field
            .replace(/([a-z])([A-Z])/g, '$1 $2')
            .replace(/Id$/, ' ID');
          const readableLabel =
            fieldLabel.charAt(0).toUpperCase() + fieldLabel.slice(1);
          return `${readableLabel}: ${message}`;
        }
      }
    }
    return '';
  };
  const validationMessage = firstValidationMessage(responseData?.errors);
  if (validationMessage) return validationMessage;
  if (responseData?.message) return responseData.message;
  if (!error?.response && error?.code === 'ECONNABORTED')
    return 'The API request timed out. Check that Django is running and try again.';
  if (!error?.response)
    return 'Cannot reach Django. Check the Sage GFX backend startup terminal and /api/health.';
  const status = error.response.status;
  if (status === 400)
    return 'Some submitted information is invalid. Review the form and try again.';
  if (status === 401)
    return 'Your session has expired. Sign in again to continue.';
  if (status === 403)
    return 'Your account does not have permission to do that.';
  if (status === 404) return 'The requested record or page could not be found.';
  if (status >= 500)
    return 'The server could not complete the request. Try again shortly.';
  return error.message || fallback;
}

export default api;
