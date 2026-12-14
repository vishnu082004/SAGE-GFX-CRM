import React from 'react';
import useAuth from '../hooks/useAuth';
import { canonicalDepartmentName } from '../constants/contentDepartments';
import AdminDashboard from './AdminDashboard.jsx';
import EmployeeDashboard from './EmployeeDashboard.jsx';
import ManagerDashboard from './ManagerDashboard.jsx';
import SmmDashboard from './SmmDashboard.jsx';
import EditorDashboard from './EditorDashboard.jsx';
import { isVideoEditorDepartment } from '../constants/contentDepartments.js';

/**
 * Home routes each account to its role or department-specific dashboard while
 * keeping the standard personal-work dashboard as the employee fallback.
 */
export default function Home() {
  const { user, hasRole } = useAuth();
  if (hasRole('admin')) return <AdminDashboard />;
  if (hasRole('department_manager')) return <ManagerDashboard />;
  if (canonicalDepartmentName(user?.department?.name) === 'SMM')
    return <SmmDashboard />;
  if (hasRole('employee') && isVideoEditorDepartment(user?.department?.name))
    return <EditorDashboard />;
  return <EmployeeDashboard />;
}
