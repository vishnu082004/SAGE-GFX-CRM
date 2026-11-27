import React from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import useAuth from '../hooks/useAuth';
import { PageLoader } from '../components/States';

/**
 * Role-scoped guard, used inside <ProtectedRoute>.
 *
 * Same caveat as ProtectedRoute, and it matters more here: this only decides
 * what to render. An employee who edits their stored user object, or types the
 * admin URL directly, still gets a 403 from the API — `authorize()` on the
 * backend is the actual boundary.
 */
export default function RoleRoute({ allow = [] }) {
  const { initialising, isAuthenticated, hasRole } = useAuth();

  if (initialising) {
    return <PageLoader />;
  }
  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }
  if (!hasRole(allow)) {
    return <Navigate to="/unauthorized" replace />;
  }

  return <Outlet />;
}
