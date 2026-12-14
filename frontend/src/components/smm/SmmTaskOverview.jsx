import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Search } from 'lucide-react';
import { formatDate } from '../../utils/format';

const TASK_BUCKETS = [
  { key: 'all', label: 'All Tasks', countKey: 'total' },
  { key: 'pending', label: 'Pending', countKey: 'pending' },
  { key: 'inProgress', label: 'In Progress', countKey: 'inProgress' },
  { key: 'completed', label: 'Completed', countKey: 'completed' },
  { key: 'overdue', label: 'Overdue', countKey: 'overdue' },
  { key: 'highPriority', label: 'High Priority', countKey: 'highPriority' },
  { key: 'dueToday', label: 'Due Today', countKey: 'dueToday' },
];

export default function SmmTaskOverview({ tasks = {} }) {
  const [bucket, setBucket] = useState('all');
  const [search, setSearch] = useState('');
  const counts = tasks?.counts || {};

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (tasks?.items || []).filter((task) => {
      if (bucket === 'pending' && !['to_do', 'pending_approval', 'revision_required'].includes(task.status)) return false;
      if (bucket === 'inProgress' && !['in_progress', 'waiting'].includes(task.status)) return false;
      if (bucket === 'completed' && task.status !== 'completed') return false;
      if (bucket === 'overdue' && !task.isOverdue) return false;
      if (bucket === 'highPriority' && task.priority !== 'high') return false;
      if (bucket === 'dueToday' && !task.isDueToday) return false;
      if (q) {
        const text = `${task.title || ''} ${task.client?.name || ''} ${task.assignedTo?.name || ''}`.toLowerCase();
        if (!text.includes(q)) return false;
      }
      return true;
    });
  }, [tasks, bucket, search]);

  return (
    <div className="smm-task-overview">
      <div className="smm-subhead">
        <div>
          <h3>SMM Task Management</h3>
          <p className="muted">Employee-wise and client-wise SMM task status, priority, and due tracking.</p>
        </div>
        <Link to="/tasks" className="btn btn-sm btn-primary">
          Open All Tasks <ArrowUpRight size={14} />
        </Link>
      </div>

      <div className="smm-bucket-row" role="tablist" aria-label="SMM task buckets">
        {TASK_BUCKETS.map((b) => (
          <button
            type="button"
            key={b.key}
            role="tab"
            aria-selected={bucket === b.key}
            className={`smm-bucket-pill ${bucket === b.key ? 'active' : ''}`}
            onClick={() => setBucket(b.key)}
          >
            <span>{b.label}</span>
            <strong>{counts[b.countKey] ?? 0}</strong>
          </button>
        ))}
      </div>

      <div className="smm-inline-search">
        <label className="editor-search">
          <Search size={14} />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search task title, client, or employee..." />
        </label>
        <span className="muted small-text">{filtered.length} tasks shown</span>
      </div>

      {!filtered.length ? (
        <div className="empty">No SMM tasks match the selected bucket or filters.</div>
      ) : (
        <div className="table-wrap smm-admin-table-wrap">
          <table className="table smm-admin-table">
            <thead>
              <tr>
                <th>Task</th>
                <th>Assigned Employee</th>
                <th>Client</th>
                <th>Priority</th>
                <th>Status</th>
                <th>Due Date</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((task) => (
                <tr key={task.id}>
                  <td>
                    <Link to={`/tasks/${task.id}`} className="link"><strong>{task.title}</strong></Link>
                    {task.isOverdue && <span className="pill pill-danger smm-inline-tag">Overdue</span>}
                  </td>
                  <td>
                    {task.assignedTo ? (
                      <Link to={`/tasks?assigneeId=${task.assignedTo.id}`} className="link">{task.assignedTo.name}</Link>
                    ) : <span className="muted">Unassigned</span>}
                  </td>
                  <td>
                    {task.client ? (
                      <Link to={`/clients/${task.client.id}`} className="link">{task.client.name}</Link>
                    ) : <span className="muted">—</span>}
                  </td>
                  <td>
                    <span className={`smm-priority ${task.priority}`}>{task.priority}</span>
                  </td>
                  <td>
                    <span className={`pill pill-${task.status === 'completed' ? 'success' : task.status === 'in_progress' ? 'info' : 'muted'}`}>
                      {String(task.status || '').replaceAll('_', ' ')}
                    </span>
                  </td>
                  <td>{formatDate(task.dueDate)}</td>
                  <td>
                    <Link to={`/tasks/${task.id}`} className="btn btn-xs">Open</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
