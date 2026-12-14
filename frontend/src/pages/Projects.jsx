import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { LayoutGrid, Pencil, Plus, Table2, Trash2 } from 'lucide-react';

import projectsApi from '../services/projectsApi';
import clientsApi from '../services/clientsApi';
import departmentsApi from '../services/departmentsApi';
import { apiErrorMessage } from '../services/api';
import useAuth from '../hooks/useAuth';
import useListQuery from '../hooks/useListQuery';
import { canonicalDepartmentName } from '../constants/contentDepartments';
import { PROJECT_STATUS, PRIORITY, optionsOf } from '../constants/labels';
import { formatDate } from '../utils/format';
import Pill from '../components/Pill';
import SearchInput from '../components/SearchInput';
import Pagination from '../components/Pagination';
import ProgressBar from '../components/ProgressBar';
import ConfirmDialog from '../components/ConfirmDialog';
import ProjectForm from '../components/ProjectForm';
import { useNotice } from '../context/ToastContext';
import { Loading } from '../components/States';

export default function Projects() {
  const { user, hasRole } = useAuth();
  const isAdmin = hasRole('admin');
  const isSmmUser = canonicalDepartmentName(user?.department?.name) === 'SMM';
  const canCreate = isAdmin || isSmmUser;
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const { filters, setFilter, data, loading, error, reload } = useListQuery(
    projectsApi.list,
    {
      search: searchParams.get('search') || '',
      status: '',
      priority: '',
      clientId: searchParams.get('clientId') || '',
      departmentId: '',
      overdue: false,
      sortBy: 'createdAt',
      sortDir: 'desc',
    }
  );

  const [viewMode, setViewMode] = useState(isSmmUser ? 'table' : 'cards');
  const [clients, setClients] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const setNotice = useNotice();

  useEffect(() => {
    if (searchParams.get('create') !== '1' || !canCreate) return;
    setEditing({});
    const next = new URLSearchParams(searchParams);
    next.delete('create');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams, canCreate]);

  useEffect(() => {
    clientsApi
      .options()
      .then(setClients)
      .catch(() => {});
    departmentsApi
      .list()
      .then(setDepartments)
      .catch(() => {});
  }, []);

  const projects = data?.projects ?? [];
  const hasFilters =
    filters.search ||
    filters.status ||
    filters.priority ||
    filters.clientId ||
    filters.departmentId ||
    filters.overdue;
  const canEditProject = (p) =>
    isAdmin ||
    (isSmmUser && canonicalDepartmentName(p.department?.name) === 'SMM');

  return (
    <div className="projects-page">
      <div className="page-head">
        <div>
          <h1>{isSmmUser ? 'SMM Projects' : 'Projects'}</h1>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 14 }}>
            {isSmmUser
              ? 'Manage social media campaigns, monthly retainers, and active deliverables'
              : 'Track active client deliverables, milestones, and deadlines'}
          </p>
        </div>
        <div className="projects-head-actions">
          <div
            className="task-view-toggle"
            role="group"
            aria-label="Project view"
          >
            <button
              type="button"
              className={viewMode === 'table' ? 'active' : ''}
              aria-pressed={viewMode === 'table'}
              onClick={() => setViewMode('table')}
            >
              <Table2 size={14} /> Table
            </button>
            <button
              type="button"
              className={viewMode === 'cards' ? 'active' : ''}
              aria-pressed={viewMode === 'cards'}
              onClick={() => setViewMode('cards')}
            >
              <LayoutGrid size={14} /> Cards
            </button>
          </div>
          {canCreate && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setEditing({})}
            >
              <Plus size={15} /> {isSmmUser ? 'New SMM Project' : 'New Project'}
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}

      <div className="toolbar">
        <SearchInput
          value={filters.search}
          onChange={(search) => setFilter({ search })}
          placeholder="Search project, code or client…"
        />
        <select
          className="select"
          value={filters.clientId}
          onChange={(e) => setFilter({ clientId: e.target.value })}
          aria-label="Filter by client"
        >
          <option value="">All Clients</option>
          {clients.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          className="select"
          value={filters.status}
          onChange={(e) => setFilter({ status: e.target.value })}
          aria-label="Filter by status"
        >
          <option value="">All Statuses</option>
          {optionsOf(PROJECT_STATUS).map((o) => (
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
          <option value="">All Priorities</option>
          {optionsOf(PRIORITY).map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        {!isSmmUser && (
          <select
            className="select"
            value={filters.departmentId}
            onChange={(e) => setFilter({ departmentId: e.target.value })}
            aria-label="Filter by department"
          >
            <option value="">All Departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        )}
        <label className="btn" style={{ cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={filters.overdue}
            onChange={(e) => setFilter({ overdue: e.target.checked })}
          />
          Overdue only
        </label>
        {hasFilters && (
          <button
            type="button"
            className="btn"
            onClick={() =>
              setFilter({
                search: '',
                status: '',
                priority: '',
                clientId: '',
                departmentId: '',
                overdue: false,
              })
            }
          >
            Clear filters
          </button>
        )}
      </div>

      {loading && !data ? (
        <Loading block />
      ) : projects.length === 0 ? (
        <p className="empty">
          {hasFilters ? 'No projects match these filters.' : 'No projects yet.'}
        </p>
      ) : viewMode === 'table' ? (
        <div className="table-wrap smm-projects-table-wrap">
          <table className="table smm-projects-table">
            <thead>
              <tr>
                <th>Project Name</th>
                <th>Client</th>
                <th>Status</th>
                <th>Priority</th>
                <th>Team</th>
                <th>Start</th>
                <th>End Date</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {projects.map((p) => (
                <tr key={p.id} className={p.isOverdue ? 'row-overdue' : ''}>
                  <td>
                    <Link to={`/projects/${p.id}`} className="link">
                      <strong>{p.name}</strong>
                    </Link>
                    <div className="muted small-text">
                      {p.projectCode || '—'}
                      {p.department?.name ? ` · ${p.department.name}` : ''}
                    </div>
                  </td>
                  <td>
                    {p.client ? (
                      <Link to={`/clients/${p.client.id}`} className="link">
                        {p.client.name}
                      </Link>
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                  <td>
                    <Pill map={PROJECT_STATUS} value={p.status} />
                  </td>
                  <td>
                    <Pill map={PRIORITY} value={p.priority} />
                  </td>
                  <td>
                    <span>
                      {p.memberCount ?? 0}
                      {p.projectManager?.name
                        ? ` (${p.projectManager.name})`
                        : ''}
                    </span>
                  </td>
                  <td>{p.startDate ? formatDate(p.startDate) : '—'}</td>
                  <td className={p.isOverdue ? 'overdue-text' : ''}>
                    {p.endDate ? formatDate(p.endDate) : '—'}
                  </td>
                  <td>
                    <div className="smm-row-actions">
                      {canEditProject(p) && (
                        <button
                          type="button"
                          className="btn btn-xs"
                          onClick={() => setEditing(p)}
                        >
                          <Pencil size={12} /> Edit
                        </button>
                      )}
                      {isAdmin && (
                        <button
                          type="button"
                          className="btn btn-xs"
                          onClick={() => setDeleting(p)}
                          aria-label={`Delete ${p.name}`}
                        >
                          <Trash2 size={12} />
                        </button>
                      )}
                      {!canEditProject(p) && (
                        <Link to={`/projects/${p.id}`} className="btn btn-xs">
                          Open
                        </Link>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="project-card-grid">
          {projects.map((p) => {
            const percent = p.taskCount
              ? Math.round((p.completedTaskCount / p.taskCount) * 100)
              : 0;
            const departmentName =
              p.department?.name === 'Web Development'
                ? 'Web Dev'
                : ['Videography', 'Video Editing'].includes(p.department?.name)
                  ? 'Video'
                  : p.department?.name;
            return (
              <article
                className={`card project-summary-card${p.isOverdue ? ' project-at-risk' : ''}`}
                key={p.id}
              >
                <div className="project-card-top">
                  {p.client ? (
                    <Link
                      to={`/clients/${p.client.id}`}
                      className="project-card-client"
                    >
                      {p.client.name}
                    </Link>
                  ) : (
                    <span className="project-card-client">No client</span>
                  )}
                  <div className="project-card-top-actions">
                    {p.isOverdue ? (
                      <span className="project-risk-pill">At Risk</span>
                    ) : (
                      <Pill map={PROJECT_STATUS} value={p.status} />
                    )}
                    {canEditProject(p) && (
                      <span className="project-card-admin-actions">
                        <button
                          type="button"
                          onClick={() => setEditing(p)}
                          aria-label={`Edit ${p.name}`}
                          title="Edit project"
                        >
                          <Pencil size={14} />
                        </button>
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => setDeleting(p)}
                            aria-label={`Delete ${p.name}`}
                            title="Delete project"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </span>
                    )}
                  </div>
                </div>
                <Link to={`/projects/${p.id}`} className="project-card-title">
                  <h2>{p.name}</h2>
                </Link>
                <p className="project-card-description">
                  {p.description?.trim() ||
                    'Project description has not been added yet.'}
                </p>
                <div className="project-card-progress">
                  <div
                    className={`project-card-progress-meta${p.isOverdue ? ' overdue-text' : ''}`}
                  >
                    <span>
                      {departmentName || 'No department'}
                      {p.endDate ? ` · Due ${p.endDate}` : ' · No deadline'}
                    </span>
                    <strong>{percent}%</strong>
                  </div>
                  <ProgressBar percent={percent} label={`${p.name} progress`} />
                </div>
              </article>
            );
          })}
        </div>
      )}

      <Pagination
        pagination={data?.pagination}
        onChange={(page) => setFilter({ page })}
      />

      {editing && (
        <EditLoader
          project={editing}
          smmMode={isSmmUser}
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
              throw new Error(
                apiErrorMessage(e, 'Could not delete the project')
              );
            }
          }}
          onClose={() => setDeleting(null)}
        />
      )}
    </div>
  );
}

function EditLoader({ project, smmMode, onClose, onSaved }) {
  const [full, setFull] = useState(project.id ? null : {});
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!project.id) return;
    projectsApi
      .detail(project.id)
      .then((d) => setFull({ ...d.project, team: d.team }))
      .catch((e) => setError(apiErrorMessage(e, 'Could not load the project')));
  }, [project.id]);

  if (error)
    return (
      <div className="alert alert-error" role="alert">
        {error}
      </div>
    );
  if (!full) return null;
  return (
    <ProjectForm
      project={project.id ? full : null}
      smmMode={smmMode}
      onClose={onClose}
      onSaved={onSaved}
    />
  );
}
