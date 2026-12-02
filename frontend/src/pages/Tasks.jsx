import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, MessageSquare } from 'lucide-react';

import tasksApi from '../services/tasksApi';
import clientsApi from '../services/clientsApi';
import projectsApi from '../services/projectsApi';
import usersApi from '../services/usersApi';
import useAuth from '../hooks/useAuth';
import useListQuery from '../hooks/useListQuery';
import { TASK_STATUS, PRIORITY, optionsOf } from '../constants/labels';
import { formatDate, toTimeInput } from '../utils/format';
import Pill from '../components/Pill';
import SearchInput from '../components/SearchInput';
import SortHeader from '../components/SortHeader';
import Pagination from '../components/Pagination';
import TaskForm from '../components/TaskForm';
import { Loading } from '../components/States';

const EMPTY_FILTERS = {
  search: '',
  status: '',
  priority: '',
  clientId: '',
  projectId: '',
  assigneeId: '',
  mine: false,
  overdue: false,
  dueFrom: '',
  dueTo: '',
};

export default function Tasks() {
  const { hasRole } = useAuth();
  const isAdmin = hasRole('admin');
  const canManageTeam = isAdmin || hasRole('department_manager');
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const { filters, setFilter, toggleSort, data, loading, error } = useListQuery(tasksApi.list, {
    ...EMPTY_FILTERS,
    search: searchParams.get('search') || '',
    clientId: searchParams.get('clientId') || '',
    projectId: searchParams.get('projectId') || '',
    // Admin-only filter (the dashboard's workload table links here).
    assigneeId: canManageTeam ? searchParams.get('assigneeId') || '' : '',
    // Employees land on their own work; they can widen it to their projects.
    // A search link (global search "see all") looks across everything visible.
    mine: !canManageTeam && !searchParams.get('search'),
    sortBy: 'dueDate',
    sortDir: 'asc',
  });

  const [clients, setClients] = useState([]);
  const [projects, setProjects] = useState([]);
  const [users, setUsers] = useState([]);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    clientsApi.options().then(setClients).catch(() => {});
    projectsApi.options().then(setProjects).catch(() => {});
    if (canManageTeam) usersApi.options().then(setUsers).catch(() => {});
  }, [canManageTeam]);

  const tasks = data?.tasks ?? [];
  const visibleProjects = filters.clientId
    ? projects.filter((p) => String(p.clientId) === String(filters.clientId))
    : projects;
  const hasFilters = Object.keys(EMPTY_FILTERS).some((k) => filters[k] && !(k === 'mine' && !canManageTeam));

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Tasks</h1>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 14 }}>
            {isAdmin ? 'All work across clients and projects.' : hasRole('department_manager') ? 'Tasks across your department.' : 'Your tasks, and tasks in projects you belong to.'}
          </p>
        </div>
    {canManageTeam && (
          <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>
            <Plus size={15} /> New task
          </button>
        )}
      </div>

      {error && <div className="alert alert-error" role="alert">{error}</div>}

      <div className="toolbar">
        <SearchInput value={filters.search} onChange={(search) => setFilter({ search })} placeholder="Search title, code, description…" />
        <select className="select" value={filters.status} onChange={(e) => setFilter({ status: e.target.value })} aria-label="Filter by status">
          <option value="">All statuses</option>
          {optionsOf(TASK_STATUS).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <select className="select" value={filters.priority} onChange={(e) => setFilter({ priority: e.target.value })} aria-label="Filter by priority">
          <option value="">All priorities</option>
          {optionsOf(PRIORITY).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <select className="select" value={filters.clientId} onChange={(e) => setFilter({ clientId: e.target.value, projectId: '' })} aria-label="Filter by client">
          <option value="">All clients</option>
          {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select className="select" value={filters.projectId} onChange={(e) => setFilter({ projectId: e.target.value })} aria-label="Filter by project">
          <option value="">All projects</option>
          {visibleProjects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        {canManageTeam && (
          <select className="select" value={filters.assigneeId} onChange={(e) => setFilter({ assigneeId: e.target.value, mine: false })} aria-label="Filter by assignee">
            <option value="">All assignees</option>
            <option value="none">— Unassigned —</option>
            {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        )}
      </div>

      <div className="toolbar">
        <label className="btn" style={{ cursor: 'pointer' }}>
          <input type="checkbox" checked={filters.mine} onChange={(e) => setFilter({ mine: e.target.checked, assigneeId: '' })} />
          Assigned to me
        </label>
        <label className="btn" style={{ cursor: 'pointer' }}>
          <input type="checkbox" checked={filters.overdue} onChange={(e) => setFilter({ overdue: e.target.checked })} />
          Overdue only
        </label>
        <label className="muted" style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
          Due from
          <input type="date" className="input" style={{ width: 'auto', minWidth: 0 }} value={filters.dueFrom} onChange={(e) => setFilter({ dueFrom: e.target.value })} />
        </label>
        <label className="muted" style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
          to
          <input type="date" className="input" style={{ width: 'auto', minWidth: 0 }} value={filters.dueTo} onChange={(e) => setFilter({ dueTo: e.target.value })} />
        </label>
        {hasFilters && (
          <button type="button" className="btn" onClick={() => setFilter({ ...EMPTY_FILTERS, mine: !canManageTeam })}>
            Clear filters
          </button>
        )}
      </div>

      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <SortHeader field="title" label="Task" filters={filters} onSort={toggleSort} />
              <th>Client / project</th>
              <SortHeader field="status" label="Status" filters={filters} onSort={toggleSort} />
              <SortHeader field="priority" label="Priority" filters={filters} onSort={toggleSort} />
              <th>Assignee</th>
              <SortHeader field="dueDate" label="Due" filters={filters} onSort={toggleSort} />
            </tr>
          </thead>
          <tbody>
            {loading && !data && <tr><td colSpan={6}><Loading block /></td></tr>}
            {!loading && tasks.length === 0 && (
              <tr><td colSpan={6} className="empty">{hasFilters ? 'No tasks match these filters.' : 'No tasks yet.'}</td></tr>
            )}
            {tasks.map((t) => (
              <tr key={t.id} className={t.isOverdue ? 'row-overdue' : ''}>
                <td>
                  <Link to={`/tasks/${t.id}`} className="link">{t.title}</Link>
                  <div className="muted" style={{ fontSize: 12, display: 'flex', gap: 8, alignItems: 'center' }}>
                    {t.taskCode}
                    {t.commentCount > 0 && (
                      <span title={`${t.commentCount} comments`} style={{ display: 'inline-flex', gap: 3, alignItems: 'center' }}>
                        <MessageSquare size={11} /> {t.commentCount}
                      </span>
                    )}
                  </div>
                </td>
                <td>
                  {t.client ? <Link to={`/clients/${t.client.id}`} className="link" style={{ fontWeight: 400 }}>{t.client.name}</Link> : <span className="muted">—</span>}
                  {t.project && (
                    <div style={{ fontSize: 12 }}>
                      <Link to={`/projects/${t.project.id}`} className="muted">{t.project.name}</Link>
                    </div>
                  )}
                </td>
                <td><Pill map={TASK_STATUS} value={t.status} /></td>
                <td><Pill map={PRIORITY} value={t.priority} /></td>
                <td>{t.assignee?.name || <span className="muted">Unassigned</span>}</td>
                <td className={t.isOverdue ? 'overdue-text' : 'muted'}>
                  {formatDate(t.dueDate)}
                  {t.dueTime && <div style={{ fontSize: 12 }}>{toTimeInput(t.dueTime)}</div>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Pagination pagination={data?.pagination} onChange={(page) => setFilter({ page })} />

      {creating && (
        <TaskForm
          defaults={{
            clientId: filters.clientId || undefined,
            projectId: filters.projectId || undefined,
          }}
          onClose={() => setCreating(false)}
          onSaved={(saved) => navigate(`/tasks/${saved.id}`)}
        />
      )}
    </div>
  );
}
