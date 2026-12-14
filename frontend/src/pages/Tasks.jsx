import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  CalendarDays,
  LayoutGrid,
  LockKeyhole,
  Plus,
  Table2,
} from 'lucide-react';

import tasksApi from '../services/tasksApi';
import clientsApi from '../services/clientsApi';
import projectsApi from '../services/projectsApi';
import usersApi from '../services/usersApi';
import departmentsApi from '../services/departmentsApi';
import useAuth from '../hooks/useAuth';
import useListQuery from '../hooks/useListQuery';
import { canonicalDepartmentName } from '../constants/contentDepartments';
import { PRIORITY, TASK_STATUS, optionsOf } from '../constants/labels';
import { formatDate, toTimeInput } from '../utils/format';
import Pill from '../components/Pill';
import SearchInput from '../components/SearchInput';
import SortHeader from '../components/SortHeader';
import Pagination from '../components/Pagination';
import TaskForm from '../components/TaskForm';
import TaskDetailDrawer from '../components/TaskDetailDrawer';
import { Loading } from '../components/States';

const EMPTY_FILTERS = {
  search: '',
  status: '',
  priority: '',
  clientId: '',
  projectId: '',
  departmentId: '',
  assigneeId: '',
  mine: false,
  overdue: false,
  dueFrom: '',
  dueTo: '',
};
const localDate = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};
const KANBAN_LANES = [
  { title: 'To Do', statuses: ['to_do'], color: 'todo' },
  {
    title: 'In Progress',
    statuses: ['in_progress', 'waiting'],
    color: 'progress',
  },
  {
    title: 'Review',
    statuses: ['pending_approval', 'revision_required'],
    color: 'review',
  },
  {
    title: 'Completed',
    statuses: ['completed', 'cancelled'],
    color: 'completed',
  },
];
const initials = (name = '') =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
const departmentLabel = (name = '') =>
  ({
    'Web Development': 'Web Dev',
    'Video Editing': 'Video Editing',
    Videography: 'Videography',
  })[name] || name;
const statusLabel = (status) =>
  ({
    to_do: 'Not Started',
    in_progress: 'In Progress',
    waiting: 'Draft / Waiting',
    pending_approval: 'Under Review',
    revision_required: 'Revision Required',
    completed: 'Completed',
    cancelled: 'Cancelled',
  })[status] || status;

export default function Tasks() {
  const { user, hasRole } = useAuth();
  const isAdmin = hasRole('admin');
  const isManager = hasRole('department_manager');
  const isSmmUser = canonicalDepartmentName(user?.department?.name) === 'SMM';
  const canManageTeam = isAdmin || isManager;
  const canCreateSmmOrEditor = isAdmin || isManager || isSmmUser;
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const { filters, setFilter, toggleSort, data, loading, error, reload } =
    useListQuery(tasksApi.list, {
      ...EMPTY_FILTERS,
      search: searchParams.get('search') || '',
      status: searchParams.get('status') || '',
      priority: searchParams.get('priority') || '',
      clientId: searchParams.get('clientId') || '',
      projectId: searchParams.get('projectId') || '',
      departmentId: searchParams.get('departmentId') || '',
      overdue: searchParams.get('overdue') === 'true',
      dueFrom:
        searchParams.get('dueFrom') ||
        (searchParams.get('due') === 'today' ? localDate() : ''),
      dueTo:
        searchParams.get('dueTo') ||
        (searchParams.get('due') === 'today' ? localDate() : ''),
      assigneeId: canCreateSmmOrEditor
        ? searchParams.get('assigneeId') || ''
        : '',
      mine:
        searchParams.get('mine') === 'true' ||
        (!canCreateSmmOrEditor && !searchParams.get('search')),
      sortBy: 'dueDate',
      sortDir: 'asc',
    });

  const [users, setUsers] = useState([]);
  const [clients, setClients] = useState([]);
  const [projects, setProjects] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [creating, setCreating] = useState(false);
  const [view, setView] = useState('table');
  const [selectedTaskId, setSelectedTaskId] = useState(null);

  useEffect(() => {
    if (searchParams.get('create') !== '1' || !canCreateSmmOrEditor) return;
    setCreating(true);
    const next = new URLSearchParams(searchParams);
    next.delete('create');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams, canCreateSmmOrEditor]);

  useEffect(() => {
    clientsApi
      .options()
      .then(setClients)
      .catch(() => {});
    projectsApi
      .options()
      .then(setProjects)
      .catch(() => {});
    if (isAdmin)
      departmentsApi
        .list()
        .then(setDepartments)
        .catch(() => {});
    if (canCreateSmmOrEditor)
      usersApi
        .options()
        .then(setUsers)
        .catch(() => {});
  }, [canCreateSmmOrEditor, isAdmin]);

  const tasks = data?.tasks ?? [];
  const totalCount = data?.pagination?.total ?? tasks.length;
  const hasFilters = Object.keys(EMPTY_FILTERS).some(
    (key) => filters[key] && !(key === 'mine' && !canCreateSmmOrEditor)
  );
  const hasAnyFilter = Boolean(
    filters.status ||
    filters.priority ||
    filters.clientId ||
    filters.projectId ||
    filters.departmentId ||
    filters.assigneeId ||
    filters.mine ||
    filters.overdue ||
    filters.dueFrom ||
    filters.dueTo ||
    filters.search
  );

  return (
    <div className="tasks-page">
      {(isSmmUser || isAdmin) && (
        <div className="editor-tabs">
          <Link className="editor-tab active" to="/tasks">
            Editor Tasks <span>{totalCount}</span>
          </Link>
          <Link className="editor-tab" to="/tasks/daily-smm">
            Daily SMM Tasks
          </Link>
        </div>
      )}

      <header className="tasks-page-head">
        <div>
          <h1>{isSmmUser ? 'SMM Tasks' : 'Tasks'}</h1>
          <p>
            {canManageTeam ? (
              <>
                <LockKeyhole size={15} /> Admin &amp; Managers view task
                execution; assigned employees update workflow status
              </>
            ) : isSmmUser ? (
              <>
                Manage editing assignments, creative handoffs, and SMM
                deliverables.
              </>
            ) : (
              <>Your assigned tasks and project work</>
            )}
          </p>
        </div>
        <div className="tasks-page-actions">
          <div className="task-view-toggle" role="group" aria-label="Task view">
            <button
              type="button"
              className={view === 'table' ? 'active' : ''}
              aria-pressed={view === 'table'}
              onClick={() => setView('table')}
            >
              <Table2 size={14} /> Table
            </button>
            <button
              type="button"
              className={view === 'kanban' ? 'active' : ''}
              aria-pressed={view === 'kanban'}
              onClick={() => setView('kanban')}
            >
              <LayoutGrid size={14} /> Kanban
            </button>
          </div>
          {canCreateSmmOrEditor && (
            <>
              <Link to="/tasks/editor/create" className="btn btn-primary">
                <Plus size={15} /> Create Editor Task
              </Link>
              <Link to="/tasks/smm/create" className="btn">
                <Plus size={15} /> Create SMM Task
              </Link>
            </>
          )}
        </div>
      </header>

      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}

      <div className="tasks-primary-filters smm-tasks-filters">
        <div className="tasks-search">
          <SearchInput
            value={filters.search}
            onChange={(search) => setFilter({ search })}
            placeholder="Search task title, code, client..."
          />
        </div>
        <select
          className="select"
          value={filters.status}
          onChange={(e) => setFilter({ status: e.target.value })}
          aria-label="Filter by status"
        >
          <option value="">All statuses</option>
          {optionsOf(TASK_STATUS).map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <select
          className="select"
          value={filters.priority}
          onChange={(e) => setFilter({ priority: e.target.value })}
          aria-label="Filter by priority"
        >
          <option value="">All priorities</option>
          {optionsOf(PRIORITY).map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <select
          className="select"
          value={filters.clientId}
          onChange={(e) => setFilter({ clientId: e.target.value })}
          aria-label="Filter by client"
        >
          <option value="">All clients</option>
          {clients.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          className="select"
          value={filters.projectId}
          onChange={(e) => setFilter({ projectId: e.target.value })}
          aria-label="Filter by project"
        >
          <option value="">All projects</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        {isAdmin && (
          <select
            className="select"
            value={filters.departmentId}
            onChange={(e) => setFilter({ departmentId: e.target.value })}
            aria-label="Filter by department"
          >
            <option value="">All departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        )}
        {canCreateSmmOrEditor && (
          <select
            className="select"
            value={filters.assigneeId}
            onChange={(e) =>
              setFilter({ assigneeId: e.target.value, mine: false })
            }
            aria-label="Filter by assignee"
          >
            <option value="">All editors / assignees</option>
            <option value="none">Unassigned</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="smm-tasks-secondary-filters">
        <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={filters.overdue}
            onChange={(e) => setFilter({ overdue: e.target.checked })}
          />
          Overdue only
        </label>
        <div className="smm-date-range-inline">
          <CalendarDays size={14} />
          <span>Date</span>
          <input
            type="date"
            className="input input-sm"
            aria-label="Due from"
            value={filters.dueFrom}
            onChange={(e) => setFilter({ dueFrom: e.target.value })}
          />
          <span>to</span>
          <input
            type="date"
            className="input input-sm"
            aria-label="Due to"
            value={filters.dueTo}
            onChange={(e) => setFilter({ dueTo: e.target.value })}
          />
        </div>
        {hasAnyFilter && (
          <button
            type="button"
            className="btn btn-sm tasks-clear-hidden"
            onClick={() =>
              setFilter({ ...EMPTY_FILTERS, mine: !canCreateSmmOrEditor })
            }
          >
            Clear filters
          </button>
        )}
      </div>

      {view === 'table' ? (
        <div className="table-wrap tasks-table-wrap">
          <table className="table tasks-table">
            <thead>
              <tr>
                <SortHeader
                  field="title"
                  label="Task"
                  filters={filters}
                  onSort={toggleSort}
                />
                <th>Client</th>
                <th>Status</th>
                <SortHeader
                  field="priority"
                  label="Priority"
                  filters={filters}
                  onSort={toggleSort}
                />
                <th>Assigned Editor</th>
                <SortHeader
                  field="dueDate"
                  label="Due"
                  filters={filters}
                  onSort={toggleSort}
                />
                <th>Workflow</th>
              </tr>
            </thead>
            <tbody>
              {loading && !data && (
                <tr>
                  <td colSpan={7}>
                    <Loading block />
                  </td>
                </tr>
              )}
              {!loading && tasks.length === 0 && (
                <tr>
                  <td colSpan={7} className="empty">
                    {hasFilters
                      ? 'No tasks match these filters.'
                      : 'No tasks yet.'}
                  </td>
                </tr>
              )}
              {tasks.map((task) => (
                <tr
                  key={task.id}
                  className={task.isOverdue ? 'row-overdue' : ''}
                >
                  <td className="tasks-title-cell">
                    <Link
                      to={`/tasks/${task.id}`}
                      className="link"
                      onClick={(event) => {
                        event.preventDefault();
                        setSelectedTaskId(task.id);
                      }}
                    >
                      {task.title}
                    </Link>
                    <div className="tasks-project-name">
                      {departmentLabel(task.department?.name) || 'General'}
                      {task.project?.name ? ` · ${task.project.name}` : ''}
                      {task.taskCode ? ` · ${task.taskCode}` : ''}
                    </div>
                  </td>
                  <td>
                    {task.client ? (
                      <Link to={`/clients/${task.client.id}`} className="link">
                        {task.client.name}
                      </Link>
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                  <td>
                    <span
                      className={`task-status-pill task-status-${task.status}`}
                    >
                      {statusLabel(task.status)}
                    </span>
                  </td>
                  <td>
                    <Pill map={PRIORITY} value={task.priority} />
                  </td>
                  <td>
                    {task.assignee?.name ? (
                      <span className="tasks-assignee">
                        <i>{initials(task.assignee.name)}</i>
                        {task.assignee.name}
                      </span>
                    ) : (
                      <span className="muted">Unassigned</span>
                    )}
                  </td>
                  <td
                    className={`${task.isOverdue ? 'overdue-text' : 'muted'} tasks-due-date`}
                  >
                    <div>
                      {task.dueDate ? formatDate(task.dueDate) : '—'}
                      {task.isOverdue ? ' · Overdue' : ''}
                    </div>
                    {task.dueTime && <small>{toTimeInput(task.dueTime)}</small>}
                    {task.createdAt && (
                      <small className="muted">
                        Assigned {formatDate(task.createdAt)}
                      </small>
                    )}
                  </td>
                  <td>
                    <Link
                      to={`/tasks/${task.id}`}
                      className="btn btn-xs"
                      onClick={(e) => {
                        e.preventDefault();
                        setSelectedTaskId(task.id);
                      }}
                    >
                      Review
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div
          className="task-kanban-board task-kanban-reference"
          aria-busy={loading}
        >
          {KANBAN_LANES.map((lane) => {
            const laneTasks = tasks.filter((task) =>
              lane.statuses.includes(task.status)
            );
            return (
              <section
                className={`task-kanban-lane card lane-${lane.color}`}
                key={lane.title}
                aria-label={`${lane.title}, ${laneTasks.length} tasks`}
              >
                <header className="task-kanban-lane-head">
                  <h2>{lane.title}</h2>
                  <span className="badge">{laneTasks.length}</span>
                </header>
                {loading && !data ? (
                  <Loading block />
                ) : laneTasks.length === 0 ? (
                  <p className="muted task-kanban-empty">No tasks</p>
                ) : (
                  laneTasks.map((task) => (
                    <Link
                      className="task-kanban-card"
                      key={task.id}
                      to={`/tasks/${task.id}`}
                      onClick={(event) => {
                        event.preventDefault();
                        setSelectedTaskId(task.id);
                      }}
                    >
                      <span className="task-kanban-card-top">
                        <Pill map={PRIORITY} value={task.priority} />
                        <time className={task.isOverdue ? 'overdue-text' : ''}>
                          {task.dueDate || '—'}
                        </time>
                      </span>
                      <strong>{task.title}</strong>
                      <span className="task-kanban-card-bottom">
                        <span className="tasks-assignee">
                          <i>{initials(task.assignee?.name || 'Unassigned')}</i>
                          {task.assignee?.name || 'Unassigned'}
                        </span>
                        <small>
                          {departmentLabel(task.department?.name) || '—'}
                        </small>
                      </span>
                    </Link>
                  ))
                )}
              </section>
            );
          })}
        </div>
      )}

      <Pagination
        pagination={data?.pagination}
        onChange={(page) => setFilter({ page })}
      />
      {creating && canCreateSmmOrEditor && (
        <TaskForm
          defaults={{
            clientId: filters.clientId || undefined,
            projectId: filters.projectId || undefined,
            departmentId: filters.departmentId || undefined,
          }}
          onClose={() => setCreating(false)}
          onSaved={(saved) => navigate(`/tasks/${saved.id}`)}
        />
      )}
      {selectedTaskId && (
        <TaskDetailDrawer
          taskId={selectedTaskId}
          onClose={() => setSelectedTaskId(null)}
          onUpdated={reload}
        />
      )}
    </div>
  );
}
