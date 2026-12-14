import React, {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import authApi from '../services/authApi';
import healthApi from '../services/healthApi';
import {
  setToken,
  getToken,
  getRefreshToken,
  getTokenExpiry,
  setUnauthorizedHandler,
  SESSION_REFRESHED,
} from '../services/api';

export const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [tokenVersion, setTokenVersion] = useState(0);
  // Distinguishes "still checking the stored token" from "definitely logged
  // out" — without it, a refresh flashes the login page before restoring.
  const [initialising, setInitialising] = useState(true);
  const [apiStatus, setApiStatus] = useState('checking');
  const [apiError, setApiError] = useState('');
  const [retryCount, setRetryCount] = useState(0);

  const clearSession = useCallback(() => {
    setToken(null);
    setUser(null);
  }, []);

  const retryApi = useCallback(() => {
    setInitialising(true);
    setApiStatus('checking');
    setApiError('');
    setRetryCount((count) => count + 1);
  }, []);

  // Let the Axios interceptor drop the session when the API rejects a token.
  useEffect(() => {
    setUnauthorizedHandler(clearSession);
    return () => setUnauthorizedHandler(null);
  }, [clearSession]);

  // Wait for both Django and its database before exposing the login or app UI.
  useEffect(() => {
    let cancelled = false;

    async function restore() {
      let lastError = '';
      let ready = false;
      for (let attempt = 0; attempt < 30 && !cancelled; attempt += 1) {
        try {
          const health = await healthApi.check();
          if (
            health.service === 'django' &&
            health.success &&
            health.data?.api === 'ok' &&
            health.data?.database === 'connected'
          ) {
            ready = true;
            break;
          }
          lastError =
            health.message ||
            'Django is running but its database is not ready.';
        } catch (error) {
          lastError =
            error.response?.data?.message ||
            'Waiting for the Django API to start.';
        }

        if (!cancelled) setApiStatus('starting');
        if (attempt < 29)
          await new Promise((resolve) => window.setTimeout(resolve, 1000));
      }

      if (cancelled) return;
      if (!ready) {
        setApiStatus('unavailable');
        setApiError(
          lastError ||
            'Django and its database did not become ready. Check the backend startup terminal and backend/.env.'
        );
        setInitialising(false);
        return;
      }

      setApiStatus('ready');
      setApiError('');
      const token = getToken();
      if (!token) {
        setInitialising(false);
        return;
      }
      const expiresAt = getTokenExpiry(token);
      if (expiresAt && expiresAt <= Date.now() + 60_000) {
        const refreshToken = getRefreshToken();
        if (!refreshToken) {
          clearSession();
          setInitialising(false);
          return;
        }
        try {
          const refreshed = await authApi.refresh(refreshToken);
          setToken(refreshed.token, refreshed.refreshToken);
        } catch {
          clearSession();
          setInitialising(false);
          return;
        }
      }
      try {
        const me = await authApi.me();
        if (!cancelled) setUser(me);
      } catch {
        if (!cancelled) clearSession();
      } finally {
        if (!cancelled) setInitialising(false);
      }
    }

    restore();
    return () => {
      cancelled = true;
    };
  }, [clearSession, retryCount]);

  // Refresh shortly before access-token expiry, and reset the timer when the
  // shared Axios interceptor refreshes a token after a 401 response.
  useEffect(() => {
    if (!user) return undefined;
    const expiresAt = getTokenExpiry();
    if (!expiresAt) return undefined;
    const timeout = window.setTimeout(
      async () => {
        const refreshToken = getRefreshToken();
        if (!refreshToken) {
          clearSession();
          return;
        }
        try {
          const refreshed = await authApi.refresh(refreshToken);
          setToken(refreshed.token, refreshed.refreshToken);
        } catch {
          clearSession();
        }
      },
      Math.min(Math.max(0, expiresAt - Date.now() - 60_000), 2147483647)
    );
    const onSessionRefreshed = () => setTokenVersion((version) => version + 1);
    window.addEventListener(SESSION_REFRESHED, onSessionRefreshed);
    return () => {
      window.clearTimeout(timeout);
      window.removeEventListener(SESSION_REFRESHED, onSessionRefreshed);
    };
  }, [user, clearSession, tokenVersion]);

  const login = useCallback(
    async (identifier, password, accountType = 'employee') => {
      const result = await authApi.login(identifier, password, accountType);
      setToken(result.token, result.refreshToken);
      setUser(result.user);
      return result.user;
    },
    []
  );

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } catch {
      // Network failure must not strand the user in a logged-in UI — the token
      // is stateless, so discarding it locally is what actually ends the session.
    } finally {
      clearSession();
    }
  }, [clearSession]);

  const value = useMemo(
    () => ({
      user,
      initialising,
      apiStatus,
      apiError,
      retryApi,
      isAuthenticated: !!user,
      role: user?.role?.name ?? null,
      // Convenience for rendering only. The backend is the authority on what is
      // actually permitted; hiding UI here is never a security control.
      hasRole: (...roles) => !!user && roles.flat().includes(user.role?.name),
      login,
      logout,
    }),
    [user, initialising, apiStatus, apiError, retryApi, login, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
