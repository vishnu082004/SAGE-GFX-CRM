import React from 'react';
import { Link } from 'react-router-dom';
import { ClipboardCheck, Eye } from 'lucide-react';
import { formatDateTime } from '../../utils/format';

export default function SmmClientMonitoring({ clients = [], date, onInspectChecklist }) {
  if (!clients.length) {
    return <div className="empty">No active SMM clients match the selected filters.</div>;
  }

  return (
    <div className="smm-client-monitoring">
      <div className="smm-subhead">
        <div>
          <h3>Client-Wise SMM Monitoring</h3>
          <p className="muted">Active clients with assigned SMM contributors, daily activity completion, and latest content status.</p>
        </div>
        <Link to={`/tasks/daily-smm${date ? `?date=${date}` : ''}`} className="btn btn-sm">
          <ClipboardCheck size={14} /> Open Full Checklist Board
        </Link>
      </div>

      <div className="table-wrap smm-admin-table-wrap">
        <table className="table smm-admin-table">
          <thead>
            <tr>
              <th>Client</th>
              <th>Assigned SMM Employees</th>
              <th>Daily Activities</th>
              <th>Daily Progress</th>
              <th>Content Status</th>
              <th>Publishing Status</th>
              <th>Last Checklist Update</th>
              <th>Checklist</th>
            </tr>
          </thead>
          <tbody>
            {clients.map((client) => (
              <tr key={client.id}>
                <td>
                  <Link to={`/clients/${client.id}`} className="link">
                    <strong>{client.name}</strong>
                  </Link>
                  <div className="muted small-text">{client.clientCode || 'Active'}</div>
                </td>
                <td>
                  {client.assignedEmployees?.length ? (
                    <div className="smm-client-chips">
                      {client.assignedEmployees.map((emp) => (
                        <Link key={emp.id} to={`/tasks?assigneeId=${emp.id}&clientId=${client.id}`} className="smm-client-chip">
                          {emp.name}
                        </Link>
                      ))}
                    </div>
                  ) : (
                    <span className="muted">No direct task assignment</span>
                  )}
                </td>
                <td>
                  <strong>{client.completedActivities}</strong> / {client.totalActivities} done
                  <div className="muted small-text">{client.pendingActivities} pending · {client.completedItems}/{client.totalItems} items</div>
                </td>
                <td>
                  <div className="smm-progress-cell">
                    <strong>{client.dailyProgress ?? 0}%</strong>
                    <div className="daily-smm-progress-track">
                      <span style={{ width: `${client.dailyProgress ?? 0}%` }} />
                    </div>
                  </div>
                </td>
                <td>
                  {client.latestContentStatus ? (
                    <span className="pill pill-info">{String(client.latestContentStatus).replaceAll('_', ' ')}</span>
                  ) : (
                    <span className="muted">—</span>
                  )}
                </td>
                <td>
                  {client.latestPublishingStatus ? (
                    <span className={`pill pill-${client.latestPublishingStatus === 'published' ? 'success' : 'muted'}`}>
                      {String(client.latestPublishingStatus).replaceAll('_', ' ')}
                    </span>
                  ) : (
                    <span className="muted">—</span>
                  )}
                </td>
                <td>
                  {client.lastUpdatedAt ? (
                    <div className="smm-last-activity">
                      <span>{client.lastUpdatedBy || 'Updated'}</span>
                      <small>{formatDateTime(client.lastUpdatedAt)}</small>
                    </div>
                  ) : (
                    <span className="muted">Not updated</span>
                  )}
                </td>
                <td>
                  <div className="smm-row-actions">
                    <button
                      type="button"
                      className="btn btn-xs btn-primary"
                      onClick={() => onInspectChecklist?.(client)}
                    >
                      <Eye size={13} /> Inspect
                    </button>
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
