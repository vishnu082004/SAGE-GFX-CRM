import axios from 'axios';

const TOKEN_KEY = 'sage_crm_token';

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

/** Reads expiry for client-side session cleanup; the backend remains authoritative. */
export function getTokenExpiry(token = getToken()) {
  try {
    const payloadPart = token?.split('.')[1];
    if (!payloadPart) return null;
    const base64 = payloadPart.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(payloadPart.length / 4) * 4, '=');
    const payload = JSON.parse(atob(base64));
    return Number.isFinite(payload.exp) ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}

export function setToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* storage unavailable (private mode) — session simply won't survive reload */
  }
}

function normalizeApiBase(value) {
  const base = String(value || '/api').trim().replace(/\/+$/, '');
  if (!base || base === '/') return '/api';
  return /\/api$/i.test(base) ? base : `${base}/api`;
}

export const API_BASE_URL = normalizeApiBase(import.meta.env?.VITE_API_BASE_URL);

const api = axios.create({
  baseURL: API_BASE_URL.replace(/\/$/, ''),
  timeout: 15000,
});

// Attach the bearer token to every outgoing request.
api.interceptors.request.use((config) => {
  const token = getToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

/**
 * Callback installed by AuthContext, so a rejected token can clear the session
 * without this module importing React.
 */
let onUnauthorized = null;
export function setUnauthorizedHandler(fn) {
  onUnauthorized = fn;
}

api.interceptors.response.use(
  (res) => res,
  (error) => {
    const status = error.response?.status;
    const isLoginCall = error.config?.url?.includes('/auth/login');

    // A 401 on any call other than login means the session is gone (expired or
    // revoked) — drop it rather than leaving the UI in a half-logged-in state.
    if (status === 401 && !isLoginCall && onUnauthorized) {
      onUnauthorized();
    }

    return Promise.reject(error);
  }
);

/** Pulls the API's { message } envelope out of an Axios error. */
export function apiErrorMessage(error, fallback = 'Something went wrong') {
  if (error?.response?.data?.message) return error.response.data.message;
  if (!error?.response && error?.code === 'ECONNABORTED') return 'The API request timed out. Check that Django is running and try again.';
  if (!error?.response) return 'Cannot reach Django. Check the Sage GFX backend startup terminal and /api/health.';
  return error.message || fallback;
}

export default api;
