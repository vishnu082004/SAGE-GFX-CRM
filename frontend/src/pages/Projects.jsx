import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, Pencil, Trash2 } from 'lucide-react';

import projectsApi from '../services/projectsApi';
import clientsApi from '../services/clientsApi';
import departmentsApi from '../services/departmentsApi';
import { apiErrorMessage } from '../services/api';
import useAuth from '../hooks/useAuth';
import useListQuery from '../hooks/useListQuery';
import { PROJECT_STATUS, PRIORITY, optionsOf } from '../constants/labels';
import { formatDate } from '../utils/format';
import Pill from '../components/Pill';
import SearchInput from '../components/SearchInput';
import SortHeader from '../components/SortHeader';
import Pagination from '../components/Pagination';
import ProgressBar from '../components/ProgressBar';
import ConfirmDialog from '../components/ConfirmDialog';
import ProjectForm from '../components/ProjectForm';
import { useNotice } from '../context/ToastContext';
import { Loading } from '../components/States';

export default function Projects() {
  const { hasRole } = useAuth();
  const isAdmin = hasRole('admin');
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const { filters, setFilter, toggleSort, data, loading, error, reload } = useListQuery(projectsApi.list, {
    search: searchParams.get('search') || '',
    status: '',
    priority: '',
    clientId: searchParams.get('clientId') || '',
    departmentId: '',
    overdue: false,
    sortBy: 'createdAt',
    sortDir: 'desc',
  });

  const [clients, setClients] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  // Success messages show as toasts.
  const setNotice = useNotice();

  useEffect(() => {
    clientsApi.options().then(setClients).catch(() => {});
    departmentsApi.list().then(setDepartments).catch(() => {});
  }, []);

  const projects = data?.projects ?? [];
  const hasFilters = filters.search || filters.status || filters.priority || filters.clientId || filters.departmentId || filters.overdue;

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Projects</h1>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 14 }}>
            {isAdmin ? 'All client projects.' : 'Projects you are part of.'}
          </p>
        </div>
        {isAdmin && (
          <button type="button" className="btn btn-primary" onClick={() => setEditing({})}>
            <Plus size={15} /> New project
          </button>
        )}
      </div>
      {error && <div className="alert alert-error" role="alert">{error}</div>}

      <div className="toolbar">
        <SearchInput value={filters.search} onChange={(search) => setFilter({ search })} placeholder="Search project, code, client…" />
        <select className="select" value={filters.clientId} onChange={(e) => setFilter({ clientId: e.target.value })} aria-label="Filter by client">
          <option value="">All clients</option>
          {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select className="select" value={filters.status} onChange={(e) => setFilter({ status: e.target.value })} aria-label="Filter by status">
          <option value="">All statuses</option>
          {optionsOf(PROJECT_STATUS).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <select className="select" value={filters.priority} onChange={(e) => setFilter({ priority: e.target.value })} aria-label="Filter by priority">
          <option value="">All priorities</option>
          {optionsOf(PRIORITY).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <select className="select" value={filters.departmentId} onChange={(e) => setFilter({ departmentId: e.target.value })} aria-label="Filter by department">
          <option value="">All departments</option>
          {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <label className="btn" style={{ cursor: 'pointer' }}>
          <input type="checkbox" checked={filters.overdue} onChange={(e) => setFilter({ overdue: e.target.checked })} />
          Overdue only
        </label>
        {hasFilters && (
          <button type="button" className="btn" onClick={() => setFilter({ search: '', status: '', priority: '', clientId: '', departmentId: '', overdue: false })}>
            Clear filters
          </button>
        )}
      </div>

      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <SortHeader field="name" label="Project" filters={filters} onSort={toggleSort} />
              <th>Client</th>
              <SortHeader field="status" label="Status" filters={filters} onSort={toggleSort} />
              <SortHeader field="priority" label="Priority" filters={filters} onSort={toggleSort} />
              <th style={{ minWidth: 140 }}>Progress</th>
              <th>Team</th>
              <SortHeader field="endDate" label="End date" filters={filters} onSort={toggleSort} />
              {isAdmin && <th aria-label="Actions" />}
            </tr>
          </thead>
          <tbody>
            {loading && !data && <tr><td colSpan={8}><Loading block /></td></tr>}
            {!loading && projects.length === 0 && (
              <tr><td colSpan={8} className="empty">{hasFilters ? 'No projects match these filters.' : 'No projects yet.'}</td></tr>
            )}
            {projects.map((p) => {
              const countable = p.taskCount;
              const percent = countable ? (p.completedTaskCount / countable) * 100 : 0;
              return (
                <tr key={p.id} className={p.isOverdue ? 'row-overdue' : ''}>
                  <td>
                    <Link to={`/projects/${p.id}`} className="link">{p.name}</Link>
                    <div className="muted" style={{ fontSize: 12 }}>
                      {p.projectCode}{p.department ? ` · ${p.department.name}` : ''}
                    </div>
                  </td>
                  <td><Link to={`/clients/${p.client.id}`} className="link" style={{ fontWeight: 400 }}>{p.client.name}</Link></td>
                  <td><Pill map={PROJECT_STATUS} value={p.status} /></td>
                  <td><Pill map={PRIORITY} value={p.priority} /></td>
                  <td>
                    <ProgressBar percent={percent} label={`${p.name} progress`} />
                    <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
                      {p.completedTaskCount}/{p.taskCount} tasks
                    </div>
                  </td>
                  <td>{p.memberCount}</td>
                  <td className={p.isOverdue ? 'overdue-text' : 'muted'}>{formatDate(p.endDate)}</td>
                  {isAdmin && (
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <button type="button" className="btn btn-sm" onClick={() => setEditing(p)} aria-label={`Edit ${p.name}`}>
                        <Pencil size={13} /> Edit
                      </button>{' '}
                      <button type="button" className="btn btn-sm" onClick={() => setDeleting(p)} aria-label={`Delete ${p.name}`}>
                        <Trash2 size={13} />
                      </button>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <Pagination pagination={data?.pagination} onChange={(page) => setFilter({ page })} />

      {editing && (
        <EditLoader
          project={editing}
          onClose={() => setEditing(null)}
          onSaved={(saved, message) => {
            const wasNew = !editing.id;
            setEditing(null);
            setNotice(message);
            if (wasNew) navigate(`/projects/${saved.id}`);
            else reload();
          }}
        />
      )}

      {deleting && (
        <ConfirmDialog
          title="Delete project"
          danger
          confirmLabel="Delete permanently"
          message={`Delete ${deleting.name}? This cannot be undone. Projects that still have tasks cannot be deleted — set them to Cancelled instead.`}
          onConfirm={async () => {
            try {
              await projectsApi.remove(deleting.id);
              setNotice(`${deleting.name} deleted.`);
              reload();
            } catch (e) {
              throw new Error(apiErrorMessage(e, 'Could not delete the project'));
            }
          }}
          onClose={() => setDeleting(null)}
        />
      )}
    </div>
  );
}

/**
 * The list rows do not carry description, notes, or the team, so editing from
 * the list fetches the full project first rather than saving blanks over them.
 */
function EditLoader({ project, onClose, onSaved }) {
  const [full, setFull] = useState(project.id ? null : {});
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!project.id) return;
    projectsApi
      .detail(project.id)
      .then((d) => setFull({ ...d.project, team: d.team }))
      .catch((e) => setError(apiErrorMessage(e, 'Could not load the project')));
  }, [project.id]);

  if (error) return <div className="alert alert-error" role="alert">{error}</div>;
  if (!full) return null;
  return <ProjectForm project={project.id ? full : null} onClose={onClose} onSaved={onSaved} />;
}
