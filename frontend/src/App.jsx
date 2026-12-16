import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';

import AppLayout from './layouts/AppLayout.jsx';
import ProtectedRoute from './routes/ProtectedRoute.jsx';
import RoleRoute from './routes/RoleRoute.jsx';
import Home from './pages/Home.jsx';
import Login from './pages/Login.jsx';
import EmployeeRegister from './pages/EmployeeRegister.jsx';
import Unauthorized from './pages/Unauthorized.jsx';
import Employees from './pages/Employees.jsx';
import Departments from './pages/Departments.jsx';
import Clients from './pages/Clients.jsx';
import ClientDetail from './pages/ClientDetail.jsx';
import Projects from './pages/Projects.jsx';
import ProjectDetail from './pages/ProjectDetail.jsx';
import Tasks from './pages/Tasks.jsx';
import TaskDetail from './pages/TaskDetail.jsx';
import DailySmmTasks from './pages/DailySmmTasks.jsx';
import SmmDashboard from './pages/SmmDashboard.jsx';
import ProductionTrackerSheet from './pages/ProductionTrackerSheet.jsx';
import CreateTaskPage from './pages/CreateTaskPage.jsx';
import ContentCalendar from './pages/ContentCalendar.jsx';
import ClientApprovalCenter from './pages/ClientApprovalCenter.jsx';
import DepartmentWorkspaces from './pages/DepartmentWorkspaces.jsx';
import MasterContentCalendar from './pages/MasterContentCalendar.jsx';
import Notifications from './pages/Notifications.jsx';
import Communications from './pages/Communications.jsx';
import ActivityLogs from './pages/ActivityLogs.jsx';
import EmployeeDashboard from './pages/EmployeeDashboard.jsx';
import Reports from './pages/Reports.jsx';
import Performance from './pages/Performance.jsx';
import MyPerformance from './pages/MyPerformance.jsx';
import Attendance from './pages/Attendance.jsx';
import EmployeeAttendance from './pages/EmployeeAttendance.jsx';
import CredentialSetup from './pages/CredentialSetup.jsx';
import Leads from './pages/Leads.jsx';
import Proposals from './pages/Proposals.jsx';
import PublicProposal from './pages/PublicProposal.jsx';
import WebsiteManagement from './pages/WebsiteManagement.jsx';
import useAuth from './hooks/useAuth.js';
import {
  CONTENT_WORKSPACE_DEPARTMENTS,
  canonicalDepartmentName,
} from './constants/contentDepartments.js';

function DepartmentContentCalendar() {
  const { user, hasRole } = useAuth();
  if (
    !hasRole('admin') &&
    !CONTENT_WORKSPACE_DEPARTMENTS.includes(
      canonicalDepartmentName(user?.department?.name)
    )
  )
    return <Unauthorized />;
  return <ContentCalendar />;
}

function ContentAccessGuard({ children }) {
  const { user, hasRole } = useAuth();
  if (
    !hasRole('admin') &&
    !CONTENT_WORKSPACE_DEPARTMENTS.includes(
      canonicalDepartmentName(user?.department?.name)
    )
  ) {
    return <Unauthorized />;
  }
  return children;
}

function SmmAccessGuard({ children }) {
  const { user, hasRole } = useAuth();
  if (
    !hasRole('admin') &&
    canonicalDepartmentName(user?.department?.name) !== 'SMM'
  )
    return <Unauthorized />;
  return children;
}

function TaskCreateAccessGuard({ children }) {
  const { user, hasRole } = useAuth();
  if (
    !hasRole('admin') &&
    !hasRole('department_manager') &&
    canonicalDepartmentName(user?.department?.name) !== 'SMM'
  ) {
    return <Unauthorized />;
  }
  return children;
}

/**
 * /login is public; everything else sits behind <ProtectedRoute>.
 *
 * Clients, projects and tasks are open to every signed-in user because the API
 * scopes what each employee can see and change. Team management stays behind
 * <RoleRoute allow={['admin']}>. All of these guards are UX only — the API
 * enforces the same rules independently.
 */
export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<EmployeeRegister />} />
      <Route path="/credential-setup" element={<CredentialSetup />} />
      <Route path="/proposal/:token" element={<PublicProposal />} />
      <Route path="/agreement/:token" element={<PublicProposal agreement />} />

      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route path="/" element={<Home />} />
          <Route path="/my-work" element={<EmployeeDashboard />} />
          <Route path="/unauthorized" element={<Unauthorized />} />

          <Route path="/clients" element={<Clients />} />
          <Route path="/proposals" element={<Proposals />} />
          <Route path="/clients/:id" element={<ClientDetail />} />
          <Route path="/projects" element={<Projects />} />
          <Route path="/projects/:id" element={<ProjectDetail />} />
          <Route path="/tasks" element={<Tasks />} />
          <Route
            path="/tasks/editor/create"
            element={
              <TaskCreateAccessGuard>
                <CreateTaskPage mode="editor" />
              </TaskCreateAccessGuard>
            }
          />
          <Route
            path="/tasks/smm/create"
            element={
              <TaskCreateAccessGuard>
                <CreateTaskPage mode="smm" />
              </TaskCreateAccessGuard>
            }
          />
          <Route
            path="/tasks/daily-smm"
            element={
              <SmmAccessGuard>
                <DailySmmTasks />
              </SmmAccessGuard>
            }
          />
          <Route
            path="/tasks/daily-smm/:clientId"
            element={
              <SmmAccessGuard>
                <DailySmmTasks />
              </SmmAccessGuard>
            }
          />
          <Route
            path="/smm-dashboard"
            element={
              <SmmAccessGuard>
                <SmmDashboard />
              </SmmAccessGuard>
            }
          />
          <Route path="/tasks/:id" element={<TaskDetail />} />
          {/* No /content/:id route: the sheet ID is a grid value, never a browser route. */}
          <Route path="/content" element={<DepartmentContentCalendar />} />
          <Route
            path="/content/sheets"
            element={
              <ContentAccessGuard>
                <ProductionTrackerSheet />
              </ContentAccessGuard>
            }
          />
          <Route
            path="/content/approvals"
            element={
              <ContentAccessGuard>
                <ClientApprovalCenter />
              </ContentAccessGuard>
            }
          />
          <Route
            path="/content/workspaces"
            element={
              <ContentAccessGuard>
                <DepartmentWorkspaces />
              </ContentAccessGuard>
            }
          />
          <Route
            path="/content/master"
            element={
              <ContentAccessGuard>
                <MasterContentCalendar />
              </ContentAccessGuard>
            }
          />
          <Route path="/notifications" element={<Notifications />} />
          <Route path="/communications" element={<Communications />} />

          <Route element={<RoleRoute allow={['employee']} />}>
            <Route path="/my-performance" element={<MyPerformance />} />
          </Route>

          <Route
            element={<RoleRoute allow={['admin', 'department_manager']} />}
          >
            <Route path="/employees" element={<Employees />} />
          </Route>
          <Route element={<RoleRoute allow={['admin']} />}>
            <Route path="/website" element={<WebsiteManagement />} />
            <Route path="/website/pages" element={<WebsiteManagement />} />
            <Route path="/website/services" element={<WebsiteManagement />} />
            <Route path="/website/portfolio" element={<WebsiteManagement />} />
            <Route path="/website/media" element={<WebsiteManagement />} />
            <Route path="/website/blog" element={<WebsiteManagement />} />
            <Route path="/website/seo" element={<WebsiteManagement />} />
            <Route path="/website/settings" element={<WebsiteManagement />} />
            <Route path="/website/enquiries" element={<WebsiteManagement />} />
            <Route path="/departments" element={<Departments />} />
            <Route path="/attendance" element={<Attendance />} />
            <Route path="/activity-logs" element={<ActivityLogs />} />
            <Route path="/reports" element={<Reports />} />
            <Route path="/performance" element={<Performance />} />
            <Route path="/leads" element={<Leads />} />
            <Route
              path="/attendance/employees/:id"
              element={<EmployeeAttendance />}
            />
          </Route>
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
