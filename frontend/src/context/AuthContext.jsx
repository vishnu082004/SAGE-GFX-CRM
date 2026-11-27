import React, { createContext, useCallback, useEffect, useMemo, useState } from 'react';
import authApi from '../services/authApi';
import { setToken, getToken, getTokenExpiry, setUnauthorizedHandler } from '../services/api';

export const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  // Distinguishes "still checking the stored token" from "definitely logged
  // out" — without it, a refresh flashes the login page before restoring.
  const [initialising, setInitialising] = useState(true);

  const clearSession = useCallback(() => {
    setToken(null);
    setUser(null);
  }, []);

  // Let the Axios interceptor drop the session when the API rejects a token.
  useEffect(() => {
    setUnauthorizedHandler(clearSession);
    return () => setUnauthorizedHandler(null);
  }, [clearSession]);

  // On boot, a stored token is only trusted after the server confirms it.
  useEffect(() => {
    let cancelled = false;

    async function restore() {
      const token = getToken();
      if (!token) {
        if (!cancelled) setInitialising(false);
        return;
      }
      const expiresAt = getTokenExpiry(token);
      if (expiresAt && expiresAt <= Date.now()) {
        clearSession();
        if (!cancelled) setInitialising(false);
        return;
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
  }, [clearSession]);

  // End the client session when its signed token expires, so a page left open
  // cannot keep issuing protected requests with an expired bearer token.
  useEffect(() => {
    if (!user) return undefined;
    const expiresAt = getTokenExpiry();
    if (!expiresAt) return undefined;
    const timeout = window.setTimeout(clearSession, Math.max(0, expiresAt - Date.now()));
    return () => window.clearTimeout(timeout);
  }, [user, clearSession]);

  const login = useCallback(async (identifier, password, accountType = 'employee') => {
    const result = await authApi.login(identifier, password, accountType);
    setToken(result.token);
    setUser(result.user);
    return result.user;
  }, []);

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
      isAuthenticated: !!user,
      role: user?.role?.name ?? null,
      // Convenience for rendering only. The backend is the authority on what is
      // actually permitted; hiding UI here is never a security control.
      hasRole: (...roles) => !!user && roles.flat().includes(user.role?.name),
      login,
      logout,
    }),
    [user, initialising, login, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
