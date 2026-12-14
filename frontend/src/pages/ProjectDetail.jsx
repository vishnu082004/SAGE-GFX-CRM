import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Pencil, Trash2, Plus } from 'lucide-react';

import projectsApi from '../services/projectsApi';
import { apiErrorMessage } from '../services/api';
import useAuth from '../hooks/useAuth';
import {
  CONTENT_STAGE,
  PROJECT_STATUS,
  TASK_STATUS,
  PRIORITY,
} from '../constants/labels';
import { formatDate, formatDateTime, daysLabel } from '../utils/format';
import Pill from '../components/Pill';
import Card from '../components/Card';
import Stat from '../components/Stat';
import ProgressBar from '../components/ProgressBar';
import ConfirmDialog from '../components/ConfirmDialog';
import ProjectForm from '../components/ProjectForm';
import TaskForm from '../components/TaskForm';
import CommunicationForm from '../components/communications/CommunicationForm';
import { CommunicationTimeline } from '../components/communications/CommunicationViews';
import { useNotice } from '../context/ToastContext';
import { Loading } from '../components/States';

/**
 * Project detail: client, team, tasks, content, deadlines, progress,
 * communications, activity.
 */
export default function ProjectDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, hasRole } = useAuth();
  const isAdmin = hasRole('admin');
  const isSmmUser =
    (user?.department?.name || '').trim().toLowerCase() === 'smm';
  const canCreateTask = isAdmin || hasRole('department_manager') || isSmmUser;

  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  // Success messages show as toasts.
  const setNotice = useNotice();
  const [editing, setEditing] = useState(false);
  const [addingTask, setAddingTask] = useState(false);
  const [milestone, setMilestone] = useState({
    title: '',
    dueDate: '',
    notes: '',
  });
  const [loggingComm, setLoggingComm] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      setData(await projectsApi.detail(id));
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not load this project'));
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
          <Link to="/projects">← Projects</Link>
        </div>
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      </div>
    );
  }
  if (!data) return <Loading block />;

  const {
    project,
    team,
    tasks,
    milestones = [],
    content,
    progress,
    deadlines,
    communications,
    activity,
  } = data;

  return (
    <div>
      <div className="breadcrumb">
        <Link to="/projects">Projects</Link> /{' '}
        <Link to={`/clients/${project.client.id}`}>{project.client.name}</Link>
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
            {project.name}
            <Pill map={PROJECT_STATUS} value={project.status} />
            <Pill map={PRIORITY} value={project.priority} />
          </h1>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 14 }}>
            {project.projectCode}
            {project.department ? ` · ${project.department.name}` : ''}
            {project.createdBy ? ` · Created by ${project.createdBy.name}` : ''}
          </p>
        </div>
        {isAdmin && (
          <div style={{ display: 'flex', gap: 8 }}>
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
              onClick={() => setDeleting(true)}
              aria-label="Delete project"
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
        <Stat value={`${progress.percent}%`} label="Complete" />
        <Stat value={progress.openTasks} label="Open tasks" />
        <Stat value={progress.completedTasks} label="Completed tasks" />
        <Stat
          value={deadlines.overdueTaskCount}
          label="Overdue tasks"
          warn={deadlines.overdueTaskCount > 0}
        />
        <Stat value={team.length} label="Team members" />
      </div>

      <div className="detail-grid">
        <div className="stack">
          <Card title="Progress">
            <ProgressBar percent={progress.percent} label="Project progress" />
            <p className="muted" style={{ margin: '8px 0 0', fontSize: 13 }}>
              {progress.completedTasks} of{' '}
              {progress.totalTasks - progress.cancelledTasks} tasks completed
              {progress.cancelledTasks > 0 &&
                ` (${progress.cancelledTasks} cancelled, not counted)`}
            </p>
            {progress.totalTasks > 0 && (
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 6,
                  marginTop: 10,
                }}
              >
                {Object.entries(progress.tasksByStatus).map(([s, n]) => (
                  <span
                    key={s}
                    className={`pill pill-${TASK_STATUS[s]?.tone || 'grey'}`}
                  >
                    {TASK_STATUS[s]?.label || s}: {n}
                  </span>
                ))}
              </div>
            )}
          </Card>

          <Card
            title={`Milestones (${milestones.length})`}
            action={
              isAdmin ? (
                <form
                  style={{ display: 'flex', gap: 6 }}
                  onSubmit={async (e) => {
                    e.preventDefault();
                    try {
                      await projectsApi.createMilestone(project.id, {
                        ...milestone,
                        dueDate: milestone.dueDate || null,
                      });
                      setMilestone({ title: '', dueDate: '', notes: '' });
                      await load();
                    } catch (err) {
                      setError(
                        apiErrorMessage(err, 'Could not create milestone')
                      );
                    }
                  }}
                >
                  <input
                    className="input"
                    aria-label="Milestone title"
                    placeholder="Milestone title"
                    required
                    value={milestone.title}
                    onChange={(e) =>
                      setMilestone({ ...milestone, title: e.target.value })
                    }
                  />
                  <input
                    className="input"
                    aria-label="Milestone due date"
                    type="date"
                    value={milestone.dueDate}
                    onChange={(e) =>
                      setMilestone({ ...milestone, dueDate: e.target.value })
                    }
                  />
                  <button className="btn btn-sm btn-primary">
                    <Plus size={13} />
                    Add
                  </button>
                </form>
              ) : null
            }
          >
            {milestones.length === 0 ? (
              <p className="muted" style={{ margin: 0 }}>
                No milestones recorded.
              </p>
            ) : (
              <ul className="list-plain">
                {milestones.map((m) => (
                  <li
                    key={m.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                    }}
                  >
                    <span>
                      <strong>{m.title}</strong>
                      <span className="muted"> · {formatDate(m.dueDate)}</span>
                    </span>
                    {isAdmin && (
                      <span style={{ display: 'flex', gap: 6 }}>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={async () => {
                            try {
                              await projectsApi.updateMilestone(
                                project.id,
                                m.id,
                                {
                                  status:
                                    m.status === 'completed'
                                      ? 'pending'
                                      : 'completed',
                                }
                              );
                              await load();
                            } catch (err) {
                              setError(
                                apiErrorMessage(
                                  err,
                                  'Could not update milestone'
                                )
                              );
                            }
                          }}
                        >
                          {m.status === 'completed' ? 'Reopen' : 'Complete'}
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label={`Delete ${m.title}`}
                          onClick={async () => {
                            try {
                              await projectsApi.removeMilestone(
                                project.id,
                                m.id
                              );
                              await load();
                            } catch (err) {
                              setError(
                                apiErrorMessage(
                                  err,
                                  'Could not delete milestone'
                                )
                              );
                            }
                          }}
                        >
                          <Trash2 size={14} />
                        </button>
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card
            title={`Tasks (${tasks.length})`}
            action={
              canCreateTask && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setAddingTask(true)}
                >
                  <Plus size={13} /> New task
                </button>
              )
            }
          >
            {tasks.length === 0 ? (
              <p className="muted" style={{ margin: 0 }}>
                No tasks in this project yet.
              </p>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Task</th>
                      <th>Status</th>
                      <th>Priority</th>
                      <th>Assignee</th>
                      <th>Due</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tasks.map((t) => {
                      const overdue =
                        t.dueDate &&
                        !['completed', 'cancelled'].includes(t.status) &&
                        deadlines.overdueTasks.some((o) => o.id === t.id);
                      return (
                        <tr key={t.id} className={overdue ? 'row-overdue' : ''}>
                          <td>
                            <Link to={`/tasks/${t.id}`} className="link">
                              {t.title}
                            </Link>
                            <div className="muted" style={{ fontSize: 12 }}>
                              {t.taskCode}
                            </div>
                          </td>
                          <td>
                            <Pill map={TASK_STATUS} value={t.status} />
                          </td>
                          <td>
                            <Pill map={PRIORITY} value={t.priority} />
                          </td>
                          <td>
                            {t.assignee?.name || (
                              <span className="muted">Unassigned</span>
                            )}
                          </td>
                          <td className={overdue ? 'overdue-text' : 'muted'}>
                            {formatDate(t.dueDate)}
                          </td>
                        </tr>
                      );
                    })}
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
                Open Calendar →
              </Link>
            }
          >
            {content.length === 0 ? (
              <p className="muted" style={{ margin: 0 }}>
                No content deliverables linked to this project yet.{' '}
                <Link to="/content/sheets" className="link">
                  Create in Content Calendar →
                </Link>
              </p>
            ) : (
              <ul className="list-plain">
                {content.map((c) => (
                  <li
                    key={c.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 10,
                    }}
                  >
                    <span>
                      <strong>{c.contentTopic || 'Untitled'}</strong>
                      <span className="muted">
                        {' '}
                        ·{' '}
                        {[c.platform, c.contentType]
                          .filter(Boolean)
                          .join(' · ') || '—'}
                        {c.finalDeadline
                          ? ` · due ${formatDate(c.finalDeadline)}`
                          : ''}
                      </span>
                    </span>
                    <Pill map={CONTENT_STAGE} value={c.status} />
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card
            title="Communications"
            action={
              <span style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <Link
                  to={`/communications?projectId=${project.id}&clientId=${project.client.id}`}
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
            <CommunicationTimeline
              items={communications}
              emptyText="No communications logged against this project yet."
            />
          </Card>
        </div>

        <div className="stack">
          <Card title="Client">
            <Link to={`/clients/${project.client.id}`} className="link">
              {project.client.name}
            </Link>
            <div className="muted" style={{ fontSize: 13, marginTop: 2 }}>
              {project.client.clientCode}
            </div>
          </Card>

          <Card title="Deadlines">
            <dl className="kv">
              <dt>Start</dt>
              <dd>{formatDate(deadlines.startDate)}</dd>
              <dt>End</dt>
              <dd>
                {formatDate(deadlines.endDate)}
                {deadlines.daysRemaining !== null &&
                  !['completed', 'cancelled'].includes(project.status) && (
                    <div
                      className={deadlines.isOverdue ? 'overdue-text' : 'muted'}
                      style={{ fontSize: 12 }}
                    >
                      {daysLabel(deadlines.daysRemaining)}
                    </div>
                  )}
              </dd>
              {project.completedAt && (
                <>
                  <dt>Completed</dt>
                  <dd>{formatDateTime(project.completedAt)}</dd>
                </>
              )}
            </dl>
            {deadlines.upcomingTasks.length > 0 && (
              <>
                <h3 style={{ fontSize: 13, margin: '14px 0 6px' }}>
                  Due in the next 7 days
                </h3>
                <ul className="list-plain">
                  {deadlines.upcomingTasks.map((t) => (
                    <li key={t.id}>
                      <Link
                        to={`/tasks/${t.id}`}
                        className="link"
                        style={{ fontWeight: 400 }}
                      >
                        {t.title}
                      </Link>
                      <span className="muted"> · {formatDate(t.dueDate)}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Card>

          <Card title={`Team (${team.length})`}>
            {team.length === 0 ? (
              <p className="muted" style={{ margin: 0 }}>
                No team members assigned.
              </p>
            ) : (
              <ul className="list-plain">
                {team.map((m) => (
                  <li key={m.id}>
                    <strong>{m.user.name}</strong>
                    {m.user.status !== 'active' && (
                      <span
                        className="pill pill-grey"
                        style={{ marginLeft: 6 }}
                      >
                        Inactive
                      </span>
                    )}
                    <div className="muted" style={{ fontSize: 12 }}>
                      {[m.user.designation, m.user.department?.name]
                        .filter(Boolean)
                        .join(' · ') || '—'}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {(project.description || project.notes) && (
            <Card title="Description & notes">
              {project.description && (
                <p className="pre-wrap" style={{ marginTop: 0 }}>
                  {project.description}
                </p>
              )}
              {project.notes && (
                <>
                  <h3 style={{ fontSize: 13, margin: '0 0 4px' }}>Notes</h3>
                  <p className="pre-wrap muted" style={{ margin: 0 }}>
                    {project.notes}
                  </p>
                </>
              )}
            </Card>
          )}

          {isAdmin && (
            <Card title="Activity">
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
        <ProjectForm
          project={{ ...project, team }}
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
          defaults={{ clientId: project.client.id, projectId: project.id }}
          onClose={() => setLoggingComm(false)}
          onSaved={(_, message) => {
            setLoggingComm(false);
            setNotice(message);
            load();
          }}
        />
      )}

      {addingTask && (
        <TaskForm
          defaults={{
            projectId: project.id,
            clientId: project.client.id,
            departmentId: project.department?.id,
          }}
          onClose={() => setAddingTask(false)}
          onSaved={(_, message) => {
            setAddingTask(false);
            setNotice(message);
            load();
          }}
        />
      )}

      {deleting && (
        <ConfirmDialog
          title="Delete project"
          danger
          confirmLabel="Delete permanently"
          message={
            progress.totalTasks > 0
              ? `${project.name} still has ${progress.totalTasks} task(s), so it cannot be deleted. Set it to Cancelled instead, or remove its tasks first.`
              : `Delete ${project.name}? This cannot be undone.`
          }
          onConfirm={async () => {
            try {
              await projectsApi.remove(project.id);
              navigate('/projects', { replace: true });
            } catch (e) {
              throw new Error(
                apiErrorMessage(e, 'Could not delete the project')
              );
            }
          }}
          onClose={() => setDeleting(false)}
        />
      )}
    </div>
  );
}
