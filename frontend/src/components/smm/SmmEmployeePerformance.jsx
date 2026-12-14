import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';

export default function SmmEmployeePerformance({ employees = [] }) {
  if (!employees.length) {
    return <div className="empty">No SMM employee performance data for the selected filters.</div>;
  }

  return (
    <div className="smm-perf-section">
      <div className="smm-subhead">
        <div>
          <h3>Employee-Wise SMM Performance</h3>
          <p className="muted">Calculated live from assigned tasks, overdue status, and completion timestamps.</p>
        </div>
        <Link to="/performance" className="btn btn-sm">
          Organization Performance <ArrowUpRight size={14} />
        </Link>
      </div>
      <div className="table-wrap smm-admin-table-wrap">
        <table className="table smm-admin-table">
          <thead>
            <tr>
              <th>Employee</th>
              <th>Assigned</th>
              <th>Completed</th>
              <th>Pending</th>
              <th>In Progress</th>
              <th>Overdue</th>
              <th>Done Today</th>
              <th>Done This Week</th>
              <th>Completion %</th>
            </tr>
          </thead>
          <tbody>
            {employees.map((emp) => (
              <tr key={emp.id}>
                <td>
                  <Link to={`/tasks?assigneeId=${emp.id}`} className="link">
                    <strong>{emp.name}</strong>
                  </Link>
                  <div className="muted small-text">{emp.employeeCode || emp.designation}</div>
                </td>
                <td>{emp.totalTasks ?? 0}</td>
                <td><span className="pill pill-success">{emp.completedTasks ?? 0}</span></td>
                <td>{emp.pendingTasks ?? 0}</td>
                <td>{emp.inProgressTasks ?? 0}</td>
                <td>
                  {emp.overdueTasks > 0 ? (
                    <span className="pill pill-danger">{emp.overdueTasks}</span>
                  ) : (
                    <span>0</span>
                  )}
                </td>
                <td><strong>{emp.tasksCompletedToday ?? 0}</strong></td>
                <td><strong>{emp.tasksCompletedThisWeek ?? 0}</strong></td>
                <td>
                  <div className="smm-progress-cell">
                    <strong>{emp.completionPercentage ?? 0}%</strong>
                    <div className="daily-smm-progress-track">
                      <span style={{ width: `${emp.completionPercentage ?? 0}%` }} />
                    </div>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
