import React from 'react';
import { Link } from 'react-router-dom';
import { ClipboardCheck, Eye, ListChecks, TrendingUp } from 'lucide-react';
import { formatDateTime } from '../../utils/format';

const initials = (name = '') => name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || '?';

export default function SmmEmployeeTable({
  employees = [],
  date,
  onViewEmployee,
  onViewPerformance,
}) {
  if (!employees.length) {
    return <div className="empty">No SMM employees found matching the current filters.</div>;
  }

  return (
    <div className="table-wrap smm-admin-table-wrap">
      <table className="table smm-admin-table">
        <thead>
          <tr>
            <th>Employee</th>
            <th>Role &amp; Status</th>
            <th>Assigned Clients</th>
            <th>Tasks (Total / Done)</th>
            <th>Pending / Active / Overdue</th>
            <th>Completion</th>
            <th>Last Activity</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {employees.map((emp) => (
            <tr key={emp.id}>
              <td>
                <div className="smm-emp-cell">
                  {emp.profileImage ? (
                    <img src={emp.profileImage} alt={emp.name} className="smm-emp-avatar-img" />
                  ) : (
                    <span className="smm-emp-avatar">{initials(emp.name)}</span>
                  )}
                  <div>
                    <strong>{emp.name}</strong>
                    <small>{emp.employeeCode || emp.username} · {emp.department || 'SMM'}</small>
                  </div>
                </div>
              </td>
              <td>
                <div className="smm-emp-status-col">
                  <span>{emp.designation || 'SMM Executive'}</span>
                  <div className="smm-status-badges">
                    <span className={`pill pill-${emp.status === 'active' ? 'success' : 'muted'}`}>
                      {emp.status || 'active'}
                    </span>
                    {emp.attendanceStatus && (
                      <span className="pill pill-info">{String(emp.attendanceStatus).replaceAll('_', ' ')}</span>
                    )}
                  </div>
                </div>
              </td>
              <td>
                {emp.assignedClients?.length ? (
                  <div className="smm-client-chips">
                    {emp.assignedClients.slice(0, 3).map((client) => (
                      <Link key={client.id} to={`/clients/${client.id}`} className="smm-client-chip">
                        {client.name}
                      </Link>
                    ))}
                    {emp.assignedClients.length > 3 && (
                      <span className="smm-chip-more">+{emp.assignedClients.length - 3}</span>
                    )}
                  </div>
                ) : (
                  <span className="muted">All active SMM clients</span>
                )}
              </td>
              <td>
                <strong>{emp.totalTasks ?? 0}</strong>{' '}
                <span className="muted">({emp.completedTasks ?? 0} done)</span>
              </td>
              <td>
                <div className="smm-task-mini-counts">
                  <span title="Pending">{emp.pendingTasks ?? 0} P</span>
                  <span title="In Progress">{emp.inProgressTasks ?? 0} IP</span>
                  <span className={emp.overdueTasks ? 'danger' : ''} title="Overdue">
                    {emp.overdueTasks ?? 0} OD
                  </span>
                </div>
              </td>
              <td>
                <div className="smm-progress-cell">
                  <strong>{emp.completionPercentage ?? 0}%</strong>
                  <div className="daily-smm-progress-track">
                    <span style={{ width: `${emp.completionPercentage ?? 0}%` }} />
                  </div>
                </div>
              </td>
              <td>
                {emp.lastActivity ? (
                  <div className="smm-last-activity">
                    <span>{emp.lastActivity.action?.replaceAll('_', ' ') || 'Activity'}</span>
                    <small>{formatDateTime(emp.lastActivity.createdAt)}</small>
                  </div>
                ) : (
                  <span className="muted">No recent activity</span>
                )}
              </td>
              <td>
                <div className="smm-row-actions">
                  <button
                    type="button"
                    className="btn btn-xs"
                    onClick={() => onViewEmployee?.(emp)}
                    title="View Employee"
                  >
                    <Eye size={13} /> Employee
                  </button>
                  <Link
                    to={`/tasks?assigneeId=${emp.id}`}
                    className="btn btn-xs"
                    title="View Assigned Tasks"
                  >
                    <ListChecks size={13} /> Tasks
                  </Link>
                  <button
                    type="button"
                    className="btn btn-xs"
                    onClick={() => onViewPerformance?.(emp.id)}
                    title="View Performance"
                  >
                    <TrendingUp size={13} /> Perf
                  </button>
                  <Link
                    to={`/tasks/daily-smm${date ? `?date=${date}` : ''}`}
                    className="btn btn-xs"
                    title="View Daily Checklist"
                  >
                    <ClipboardCheck size={13} /> Checklist
                  </Link>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
