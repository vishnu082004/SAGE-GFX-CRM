import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Pencil, Trash2, Plus } from 'lucide-react';

import clientsApi from '../services/clientsApi';
import { apiErrorMessage } from '../services/api';
import useAuth from '../hooks/useAuth';
import {
  CLIENT_STATUS,
  CONTENT_STAGE,
  PROJECT_STATUS,
  TASK_STATUS,
  PRIORITY,
  optionsOf,
} from '../constants/labels';
import { formatDate, formatDateTime } from '../utils/format';
import Pill from '../components/Pill';
import Card from '../components/Card';
import Stat from '../components/Stat';
import ConfirmDialog from '../components/ConfirmDialog';
import ClientForm from '../components/ClientForm';
import ProjectForm from '../components/ProjectForm';
import CommunicationForm from '../components/communications/CommunicationForm';
import { CommunicationTimeline } from '../components/communications/CommunicationViews';
import { useNotice } from '../context/ToastContext';
import { Loading } from '../components/States';

/**
 * Client 360° — the foundation page. Every section is backed by a real query
 * now; sections for later phases (communications, content) render their empty
 * state until those modules start writing data.
 */
export default function ClientDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { hasRole } = useAuth();
  const isAdmin = hasRole('admin');

  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  // Success messages show as toasts.
  const setNotice = useNotice();
  const [editing, setEditing] = useState(false);
  const [addingProject, setAddingProject] = useState(false);
  const [loggingComm, setLoggingComm] = useState(false);
  const [confirm, setConfirm] = useState(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setData(await clientsApi.overview(id));
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not load this client'));
    }
  }, [id]);

  useEffect(() => {
    setData(null);
    load();
  }, [load]);

  if (error && !data) {
    return (
      <div>
        <div className="breadcrumb">
          <Link to="/clients">← Clients</Link>
        </div>
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      </div>
    );
  }
  if (!data) return <Loading block />;

  const {
    client,
    summary,
    projects,
    recentTasks,
    content = [],
    assignedEditors = [],
    communications,
    activity,
  } = data;

  async function changeStatus(status) {
    try {
      await clientsApi.setStatus(client.id, status);
      setNotice(`Status changed to ${CLIENT_STATUS[status].label}.`);
      load();
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not change the status'));
    }
  }

  return (
    <div>
      <div className="breadcrumb">
        <Link to="/clients">← Clients</Link>
      </div>

      <div className="page-head">
        <div>
          <h1
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              flexWrap: 'wrap',
            }}
          >
            {client.name} <Pill map={CLIENT_STATUS} value={client.status} />
          </h1>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 14 }}>
            {client.clientCode} · Client since {formatDate(client.startDate)}
          </p>
        </div>
        {isAdmin && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <select
              className="select"
              style={{ width: 'auto' }}
              value={client.status}
              onChange={(e) => changeStatus(e.target.value)}
              aria-label="Change client status"
            >
              {optionsOf(CLIENT_STATUS).map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn"
              onClick={() => setEditing(true)}
            >
              <Pencil size={14} /> Edit
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => setConfirm('delete')}
              aria-label="Delete client"
            >
              <Trash2 size={14} />
            </button>
          </div>
        )}
      </div>
      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}

      <div className="stats">
        <Stat value={summary.projectCount} label="Projects" />
        <Stat value={summary.activeProjectCount} label="Active projects" />
        <Stat value={summary.openTaskCount} label="Open tasks" />
        <Stat value={summary.completedTaskCount} label="Completed tasks" />
        <Stat
          value={summary.overdueTaskCount}
          label="Overdue tasks"
          warn={summary.overdueTaskCount > 0}
        />
      </div>

      <div className="detail-grid">
        <div className="stack">
          <Card
            title={`Projects (${projects.length})`}
            action={
              isAdmin && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setAddingProject(true)}
                >
                  <Plus size={13} /> New project
                </button>
              )
            }
          >
            {projects.length === 0 ? (
              <p className="muted" style={{ margin: 0 }}>
                No projects yet.
              </p>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Project</th>
                      <th>Status</th>
                      <th>Priority</th>
                      <th>Tasks</th>
                      <th>End date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {projects.map((p) => (
                      <tr key={p.id}>
                        <td>
                          <Link to={`/projects/${p.id}`} className="link">
                            {p.name}
                          </Link>
                          <div className="muted" style={{ fontSize: 12 }}>
                            {p.projectCode}
                            {p.department ? ` · ${p.department.name}` : ''}
                          </div>
                        </td>
                        <td>
                          <Pill map={PROJECT_STATUS} value={p.status} />
                        </td>
                        <td>
                          <Pill map={PRIORITY} value={p.priority} />
                        </td>
                        <td>{p.taskCount}</td>
                        <td className="muted">{formatDate(p.endDate)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card
            title="Tasks"
            action={
              <Link
                to={`/tasks?clientId=${client.id}`}
                className="link"
                style={{ fontSize: 13 }}
              >
                View all →
              </Link>
            }
          >
            {recentTasks.length === 0 ? (
              <p className="muted" style={{ margin: 0 }}>
                No tasks yet.
              </p>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Task</th>
                      <th>Status</th>
                      <th>Assignee</th>
                      <th>Due</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recentTasks.map((t) => (
                      <tr key={t.id}>
                        <td>
                          <Link to={`/tasks/${t.id}`} className="link">
                            {t.title}
                          </Link>
                          <div className="muted" style={{ fontSize: 12 }}>
                            {t.taskCode}
                            {t.project ? ` · ${t.project.name}` : ''}
                          </div>
                        </td>
                        <td>
                          <Pill map={TASK_STATUS} value={t.status} />
                        </td>
                        <td>
                          {t.assignee?.name || (
                            <span className="muted">Unassigned</span>
                          )}
                        </td>
                        <td className="muted">{formatDate(t.dueDate)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card
            title={`Content Deliverables (${content.length})`}
            action={
              <Link
                to="/content/master"
                className="link"
                style={{ fontSize: 13 }}
              >
                Content Calendar →
              </Link>
            }
          >
            {content.length === 0 ? (
              <p className="muted" style={{ margin: 0 }}>
                No content deliverables scheduled for this client yet.
              </p>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Topic</th>
                      <th>Format</th>
                      <th>Stage</th>
                      <th>Editor / Owner</th>
                      <th>Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {content.map((c) => (
                      <tr key={c.id}>
                        <td>
                          <strong>{c.topic}</strong>
                        </td>
                        <td className="muted">
                          {[c.platform, c.contentType]
                            .filter(Boolean)
                            .join(' · ') || '—'}
                        </td>
                        <td>
                          <Pill map={CONTENT_STAGE} value={c.status} />
                        </td>
                        <td className="muted">
                          {c.designer?.name ||
                            c.assignedTo?.name ||
                            'Unassigned'}
                        </td>
                        <td className="muted">{formatDate(c.contentDate)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card
            title="Communications"
            action={
              <span style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <Link
                  to={`/communications?clientId=${client.id}`}
                  className="link"
                  style={{ fontSize: 13 }}
                >
                  View all →
                </Link>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setLoggingComm(true)}
                >
                  <Plus size={13} /> Log
                </button>
              </span>
            }
          >
            <CommunicationTimeline items={communications} />
          </Card>
        </div>

        <div className="stack">
          <Card title="Details">
            <dl className="kv">
              <dt>Contact person</dt>
              <dd>{client.contactPerson || '—'}</dd>
              <dt>Phone</dt>
              <dd>
                {client.phone ? (
                  <a href={`tel:${client.phone}`} className="link">
                    {client.phone}
                  </a>
                ) : (
                  '—'
                )}
              </dd>
              <dt>Email</dt>
              <dd>
                {client.email ? (
                  <a href={`mailto:${client.email}`} className="link">
                    {client.email}
                  </a>
                ) : (
                  '—'
                )}
              </dd>
              <dt>Services</dt>
              <dd>
                {client.services?.length
                  ? client.services.map((service) => service.name).join(', ')
                  : '—'}
              </dd>
              <dt>Assigned editors</dt>
              <dd>
                {assignedEditors.length
                  ? assignedEditors.map((ed) => ed.name).join(', ')
                  : 'None assigned'}
              </dd>
              <dt>Address</dt>
              <dd className="pre-wrap">{client.address || '—'}</dd>
              <dt>Start date</dt>
              <dd>{formatDate(client.startDate)}</dd>
              <dt>Created</dt>
              <dd>{formatDateTime(client.createdAt)}</dd>
            </dl>
          </Card>

          <Card title="Notes">
            <p className="pre-wrap" style={{ margin: 0 }}>
              {client.notes || <span className="muted">No notes.</span>}
            </p>
          </Card>

          {isAdmin && (
            <Card title="Recent activity">
              {activity.length === 0 ? (
                <p className="muted" style={{ margin: 0 }}>
                  No activity recorded yet.
                </p>
              ) : (
                <ul className="list-plain timeline">
                  {activity.map((a) => (
                    <li key={a.id}>
                      <span>{a.description}</span>
                      <span className="meta">
                        {a.user?.name || 'System'} ·{' '}
                        {formatDateTime(a.createdAt)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}
        </div>
      </div>

      {editing && (
        <ClientForm
          client={client}
          onClose={() => setEditing(false)}
          onSaved={(_, message) => {
            setEditing(false);
            setNotice(message);
            load();
          }}
        />
      )}

      {loggingComm && (
        <CommunicationForm
          defaults={{ clientId: client.id }}
          onClose={() => setLoggingComm(false)}
          onSaved={(_, message) => {
            setLoggingComm(false);
            setNotice(message);
            load();
          }}
        />
      )}

      {addingProject && (
        <ProjectForm
          defaultClientId={client.id}
          onClose={() => setAddingProject(false)}
          onSaved={(saved) => navigate(`/projects/${saved.id}`)}
        />
      )}

      {confirm === 'delete' && (
        <ConfirmDialog
          title="Delete client"
          danger
          confirmLabel="Delete permanently"
          message={
            summary.projectCount > 0 || summary.taskCount > 0
              ? `${client.name} still has ${summary.projectCount} project(s) and ${summary.taskCount} task(s), so it cannot be deleted. Set it to Inactive instead, or remove that work first.`
              : `Delete ${client.name}? This cannot be undone.`
          }
          onConfirm={async () => {
            try {
              await clientsApi.remove(client.id);
              navigate('/clients', { replace: true });
            } catch (e) {
              throw new Error(
                apiErrorMessage(e, 'Could not delete the client')
              );
            }
          }}
          onClose={() => setConfirm(null)}
        />
      )}
    </div>
  );
}
