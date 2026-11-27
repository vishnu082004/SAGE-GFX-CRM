import React from 'react';
import useAuth from '../hooks/useAuth';
import AdminDashboard from './AdminDashboard.jsx';
import EmployeeDashboard from './EmployeeDashboard.jsx';

/**
 * Home: admins get the organisation dashboard, everyone else their own work.
 * Admins reach their personal task view at /my-work.
 */
export default function Home() {
  const { hasRole } = useAuth();
  return hasRole('admin') ? <AdminDashboard /> : <EmployeeDashboard />;
}
