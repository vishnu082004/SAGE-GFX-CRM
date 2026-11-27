import React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import useAuth from '../hooks/useAuth';
import { PageLoader } from '../components/States';

/**
 * Route guard for logged-in users.
 *
 * This is navigation UX, not security: it stops an unauthenticated visitor from
 * landing on a page that would only show errors. Every protected piece of data
 * is gated server-side by `authenticate` regardless of what renders here.
 */
export default function ProtectedRoute() {
  const { isAuthenticated, initialising } = useAuth();
  const location = useLocation();

  if (initialising) {
    return <PageLoader />;
  }

  if (!isAuthenticated) {
    // `state.from` lets the login page send the user back where they were headed.
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  return <Outlet />;
}
