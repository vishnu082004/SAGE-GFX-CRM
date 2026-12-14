import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  CalendarDays,
  CheckCircle2,
  Clapperboard,
  ExternalLink,
  Film,
  Link2,
  RefreshCw,
  Scissors,
  Search,
  Send,
  Table2,
  Video,
} from 'lucide-react';

import dashboardApi from '../services/dashboardApi';
import tasksApi from '../services/tasksApi';
import contentApi from '../services/contentApi';
import { apiErrorMessage } from '../services/api';
import useAuth from '../hooks/useAuth';
import { useNotice } from '../context/ToastContext';
import {
  CLIENT_STATUS,
  PRIORITY,
  PROJECT_STATUS,
  TASK_STATUS,
} from '../constants/labels';
import { formatDate, safeHttpUrl } from '../utils/format';
import { countOpenTasks, getOpenTaskCount } from '../utils/editorDashboard';
import Card from '../components/Card';
import Pill from '../components/Pill';
import Stat from '../components/Stat';
import { Loading } from '../components/States';

const ACTIVE_PROJECT_STATUSES = new Set([
  'not_started',
  'in_progress',
  'pending_approval',
  'revision_required',
]);
const REVIEW_PROJECT_STATUSES = new Set([
  'pending_approval',
  'revision_required',
]);
const EDITOR_PROJECT_STATUS = {
  ...PROJECT_STATUS,
  pending_approval: { ...PROJECT_STATUS.pending_approval, label: 'In Review' },
};
const TASK_FILTERS = [
  { key: 'all', label: 'All Open' },
  { key: 'to_do', label: 'Not Started' },
  { key: 'in_progress', label: 'Editing' },
  { key: 'revision_required', label: 'Revisions' },
  { key: 'pending_approval', label: 'Under Review' },
];
const CONTENT_STAGE_LABELS = {
  planning: { label: 'Not Started', tone: 'neutral' },
  plan_review: { label: 'Plan Review', tone: 'neutral' },
  plan_approved: { label: 'Approved Brief', tone: 'accent' },
  in_production: { label: 'Editing', tone: 'warning' },
  smm_review: { label: 'Sent for SMM Review', tone: 'accent' },
  final_review: { label: 'Final Review', tone: 'accent' },
  revision_requested: { label: 'Revision Requested', tone: 'danger' },
  approved: { label: 'Approved', tone: 'success' },
  completed: { label: 'Completed', tone: 'success' },
  published: { label: 'Published', tone: 'success' },
};

export default function EditorDashboard() {
  const { user } = useAuth();
  const setNotice = useNotice();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [clientFilter, setClientFilter] = useState('');
  const [taskFilter, setTaskFilter] = useState('all');
  const [busyTaskId, setBusyTaskId] = useState(null);
  const [busyContentId, setBusyContentId] = useState(null);
  const [contentDrafts, setContentDrafts] = useState({});
  const requestRef = useRef(null);
  const lastRefreshRef = useRef(0);

  const load = useCallback(() => {
    if (requestRef.current) return requestRef.current;
    setRefreshing(true);
    setError(null);
    const request = dashboardApi
      .videoEditor()
      .then((payload) => {
        setData(payload);
        lastRefreshRef.current = Date.now();
      })
      .catch((err) =>
        setError(apiErrorMessage(err, 'Could not load your editor dashboard'))
      )
      .finally(() => {
        requestRef.current = null;
        setRefreshing(false);
      });
    requestRef.current = request;
    return request;
  }, []);

  useEffect(() => {
    load();
    const refreshWhenVisible = () => {
      if (
        document.visibilityState === 'visible' &&
        Date.now() - lastRefreshRef.current > 5000
      )
        load();
    };
    window.addEventListener('focus', refreshWhenVisible);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => {
      window.removeEventListener('focus', refreshWhenVisible);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [load]);

  const clients = data?.assignedClients || [];
  const assignedProjects = data?.assignedProjects || [];
  const tasks = data?.tasks || [];
  const contentItems = data?.contentItems || [];
  const revisions = data?.revisions || [];

  const visibleTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (clientFilter && String(t.client?.id || '') !== clientFilter)
        return false;
      if (taskFilter !== 'all' && t.status !== taskFilter) return false;
      return true;
    });
  }, [tasks, clientFilter, taskFilter]);

  const visibleContent = useMemo(() => {
    if (!clientFilter) return contentItems;
    return contentItems.filter(
      (item) => String(item.clientId || item.client?.id || '') === clientFilter
    );
  }, [contentItems, clientFilter]);

  const visibleProjects = useMemo(() => {
    const term = search.trim().toLowerCase();
    return assignedProjects.filter((project) => {
      const matchesSearch =
        !term ||
        [project.name, project.projectCode, project.client?.name].some(
          (value) =>
            String(value || '')
              .toLowerCase()
              .includes(term)
        );
      const matchesClient =
        !clientFilter || String(project.client?.id) === clientFilter;
      const matchesStatus =
        statusFilter === 'all' ||
        (statusFilter === 'in_progress' && project.status === 'in_progress') ||
        (statusFilter === 'in_review' &&
          REVIEW_PROJECT_STATUSES.has(project.status)) ||
        (statusFilter === 'completed' && project.status === 'completed') ||
        (statusFilter === 'on_hold' && project.status === 'on_hold');
      return matchesSearch && matchesClient && matchesStatus;
    });
  }, [assignedProjects, clientFilter, search, statusFilter]);

  const stats = useMemo(() => {
    const counts = data?.counts || {};
    return {
      clients: counts.assignedClients ?? clients.length,
      projects: counts.assignedProjects ?? assignedProjects.length,
      openTasks: counts.openTasks ?? countOpenTasks(assignedProjects),
      revisions:
        (counts.revisionTasks || 0) + (counts.openRevisions || 0) ||
        revisions.length,
      deliverables: counts.assignedContent ?? contentItems.length,
      completedWeek: counts.completedThisWeek ?? 0,
    };
  }, [
    assignedProjects,
    clients.length,
    contentItems.length,
    data,
    revisions.length,
  ]);

  const projectsByClient = useMemo(() => {
    const grouped = new Map();
    for (const project of assignedProjects) {
      const key = String(project.client?.id);
      grouped.set(key, [...(grouped.get(key) || []), project]);
    }
    return grouped;
  }, [assignedProjects]);

  const openRevisionsByContent = useMemo(() => {
    const map = new Map();
    for (const rev of revisions) {
      if (rev.contentId && !map.has(rev.contentId)) map.set(rev.contentId, rev);
    }
    return map;
  }, [revisions]);

  useEffect(() => {
    if (
      clientFilter &&
      data &&
      !clients.some((client) => String(client.id) === clientFilter)
    ) {
      setClientFilter('');
    }
  }, [clientFilter, clients, data]);

  async function handleTaskStatus(taskId, nextStatus, labelText) {
    setBusyTaskId(taskId);
    setError(null);
    try {
      await tasksApi.setStatus(taskId, nextStatus);
      setNotice(labelText);
      await load();
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not update task status'));
    } finally {
      setBusyTaskId(null);
    }
  }

  function getDraftValue(item, key) {
    return (
      contentDrafts[item.id]?.[key] ??
      (key === 'renderLink'
        ? item.finalDeliveryLink || item.draftLink || ''
        : item.notes || '')
    );
  }

  function setDraftField(itemId, key, val) {
    setContentDrafts((prev) => ({
      ...prev,
      [itemId]: { ...(prev[itemId] || {}), [key]: val },
    }));
  }

  async function handleContentSubmit(item, nextStatus, labelText) {
    const linkVal = getDraftValue(item, 'renderLink').trim();
    const notesVal = getDraftValue(item, 'notes').trim();
    if (nextStatus === 'smm_review' && !linkVal) {
      setError(
        'Paste a draft or final render link before sending this deliverable to SMM Review.'
      );
      return;
    }
    setBusyContentId(item.id);
    setError(null);
    try {
      await contentApi.editorSubmit(item.id, {
        status: nextStatus,
        draftLink: linkVal || null,
        finalDeliveryLink:
          nextStatus === 'smm_review'
            ? linkVal || null
            : item.finalDeliveryLink || null,
        notes: notesVal || null,
      });
      setNotice(labelText);
      await load();
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not save creative deliverable'));
    } finally {
      setBusyContentId(null);
    }
  }

  return (
    <div className="editor-dashboard dashboard-page">
      <header className="editor-dashboard-head">
        <div className="editor-dashboard-welcome">
          <span className="editor-dashboard-icon">
            <Video size={18} aria-hidden="true" />
          </span>
          <div>
            <p className="editor-eyebrow">VIDEO EDITING WORKSPACE</p>
            <h1>
              {data?.greeting || 'Welcome back'},{' '}
              {user?.name?.split(' ')[0] || 'Editor'}
            </h1>
            <p className="muted">
              Your assigned editing tasks, client reels, revision requests, and
              production deliverables.
            </p>
          </div>
        </div>
        <div className="editor-dashboard-actions">
          <span className="editor-profile-chip">
            <span className="editor-profile-avatar">
              {initials(user?.name)}
            </span>
            <span>
              <strong>{user?.name || 'Editor'}</strong>
              <small>
                {user?.designation || user?.department?.name || 'Video Editing'}
              </small>
            </span>
          </span>
          <Link className="btn" to="/content/sheets">
            <Table2 size={15} /> Production Sheet
          </Link>
          <Link className="btn" to="/tasks">
            <Scissors size={15} /> All Tasks
          </Link>
          <Link className="btn" to="/notifications">
            <Bell size={15} /> Notifications
          </Link>
          <button
            type="button"
            className="btn"
            onClick={load}
            disabled={refreshing}
            aria-label="Refresh editor dashboard"
          >
            <RefreshCw size={14} className={refreshing ? 'spin' : ''} /> Refresh
          </button>
        </div>
      </header>

      <div className="editor-dashboard-date">
        <CalendarDays size={14} aria-hidden="true" />
        {new Date().toLocaleDateString(undefined, {
          weekday: 'long',
          year: 'numeric',
          month: 'long',
          day: 'numeric',
        })}
      </div>

      {error && (
        <div className="alert alert-error" role="alert">
          <span>{error}</span>
          <button
            className="btn btn-sm"
            type="button"
            onClick={load}
            disabled={refreshing}
          >
            Retry
          </button>
        </div>
      )}
      {!data && !error && (
        <Loading block label="Loading your Video Editing workspace…" />
      )}

      {data && (
        <>
          <section
            className="editor-stats"
            aria-label="Editor workload summary"
          >
            <Stat value={stats.clients} label="Assigned Clients" />
            <Stat value={stats.projects} label="Assigned Projects" />
            <Stat value={stats.openTasks} label="Open Editing Tasks" />
            <Stat value={stats.deliverables} label="Content Deliverables" />
            <Stat value={stats.completedWeek} label="Completed (7d)" />
            <Stat value={stats.revisions} label="Revisions Needed" />
          </section>

          <div className="editor-main-split">
            <Card
              className="editor-queue-section"
              title={`Assigned Editing Tasks (${visibleTasks.length})`}
              action={
                <Link to="/tasks" className="link">
                  View all tasks →
                </Link>
              }
            >
              <div
                className="editor-filter-pills"
                role="tablist"
                aria-label="Filter editing tasks"
              >
                {TASK_FILTERS.map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={taskFilter === tab.key}
                    className={`editor-filter-pill${taskFilter === tab.key ? ' is-active' : ''}`}
                    onClick={() => setTaskFilter(tab.key)}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {visibleTasks.length === 0 ? (
                <p className="empty">
                  No open editing tasks match this filter right now.
                </p>
              ) : (
                <div className="editor-task-list">
                  {visibleTasks.map((task) => {
                    const busy = busyTaskId === task.id;
                    return (
                      <article
                        key={task.id}
                        className={`editor-task-item${task.isOverdue ? ' is-overdue' : ''}`}
                      >
                        <div className="editor-task-top">
                          <div>
                            <span className="editor-task-code">
                              {task.taskCode}
                            </span>
                            <Link
                              to={`/tasks/${task.id}`}
                              className="editor-task-title"
                            >
                              {task.title}
                            </Link>
                          </div>
                          <div className="editor-task-badges">
                            <Pill map={PRIORITY} value={task.priority} />
                            <Pill map={TASK_STATUS} value={task.status} />
                          </div>
                        </div>

                        <div className="editor-task-meta">
                          <span>{task.client?.name || 'No client'}</span>
                          {task.project && <span>· {task.project.name}</span>}
                          {task.content && (
                            <span>
                              · Reel/Post:{' '}
                              {task.content.contentTopic ||
                                `#${task.content.id}`}
                            </span>
                          )}
                          <span
                            className={task.isOverdue ? 'overdue-text' : ''}
                          >
                            · Due{' '}
                            {task.dueDate
                              ? formatDate(task.dueDate)
                              : 'Unscheduled'}
                            {task.isOverdue ? ' (Overdue)' : ''}
                          </span>
                        </div>

                        {task.notes && (
                          <p className="editor-task-notes">{task.notes}</p>
                        )}

                        <div className="editor-task-actions">
                          {task.canChangeStatus &&
                            task.status !== 'in_progress' &&
                            task.status !== 'pending_approval' && (
                              <button
                                type="button"
                                className="btn btn-sm"
                                disabled={busy}
                                onClick={() =>
                                  handleTaskStatus(
                                    task.id,
                                    'in_progress',
                                    'Editing started — SMM & Admin updated.'
                                  )
                                }
                              >
                                <Scissors size={13} /> Start Editing
                              </button>
                            )}
                          {task.canChangeStatus &&
                            task.status !== 'pending_approval' && (
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                disabled={busy}
                                onClick={() =>
                                  handleTaskStatus(
                                    task.id,
                                    'pending_approval',
                                    'Task submitted for SMM / Admin review.'
                                  )
                                }
                              >
                                <Send size={13} /> Send for Review
                              </button>
                            )}
                          {task.canChangeStatus && (
                            <button
                              type="button"
                              className="btn btn-sm"
                              disabled={busy}
                              onClick={() =>
                                handleTaskStatus(
                                  task.id,
                                  'completed',
                                  'Editing task marked completed.'
                                )
                              }
                            >
                              <CheckCircle2 size={13} /> Mark Completed
                            </button>
                          )}
                          <Link
                            to={`/tasks/${task.id}`}
                            className="link editor-task-open"
                          >
                            Open task →
                          </Link>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </Card>

            <Card
              className="editor-queue-section"
              title={`Content Deliverables & Revisions (${visibleContent.length})`}
              action={
                <Link to="/content/sheets" className="link">
                  Open sheet view →
                </Link>
              }
            >
              {visibleContent.length === 0 ? (
                <p className="empty">
                  No active Content Calendar videos or reels are assigned to you
                  yet.
                </p>
              ) : (
                <div className="editor-deliverable-grid">
                  {visibleContent.map((item) => {
                    const busy = busyContentId === item.id;
                    const openRev = openRevisionsByContent.get(item.id);
                    const stageMeta = CONTENT_STAGE_LABELS[item.status] || {
                      label: item.status,
                      tone: 'neutral',
                    };
                    return (
                      <article
                        key={item.id}
                        className="editor-deliverable-card"
                      >
                        <div className="editor-deliverable-head">
                          <div>
                            <span className="editor-deliverable-kicker">
                              <Clapperboard size={12} />{' '}
                              {item.clientName || 'Client'} · {item.platform} ·{' '}
                              {item.contentType || 'Video'}
                            </span>
                            <h3 className="editor-deliverable-title">
                              {item.topic}
                            </h3>
                          </div>
                          <span
                            className={`editor-stage-pill tone-${stageMeta.tone}`}
                          >
                            {stageMeta.label}
                          </span>
                        </div>

                        {(openRev?.feedback ||
                          (item.status === 'revision_requested' &&
                            item.feedback)) && (
                          <div className="editor-revision-banner">
                            <AlertTriangle size={14} />
                            <div>
                              <strong>
                                Revision Requested
                                {openRev?.revisionNumber
                                  ? ` (#${openRev.revisionNumber})`
                                  : ''}
                                :
                              </strong>{' '}
                              {openRev?.feedback || item.feedback}
                            </div>
                          </div>
                        )}

                        <div className="editor-deliverable-dates">
                          <span>
                            Publish:{' '}
                            <b>
                              {item.contentDate
                                ? formatDate(item.contentDate)
                                : 'TBD'}
                            </b>
                          </span>
                          <span>
                            Edit Due:{' '}
                            <b>
                              {item.designDeadline || item.dueDate
                                ? formatDate(
                                    item.designDeadline || item.dueDate
                                  )
                                : 'TBD'}
                            </b>
                          </span>
                          {item.assignedTo && (
                            <span>
                              SMM Lead: <b>{item.assignedTo.name}</b>
                            </span>
                          )}
                        </div>

                        {item.productionInstructions && (
                          <p className="editor-task-notes">
                            {item.productionInstructions}
                          </p>
                        )}

                        {safeHttpUrl(item.assetLink) && (
                          <a
                            className="editor-raw-link"
                            href={safeHttpUrl(item.assetLink)}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <Film size={13} /> Open Raw Footage / Reference
                            Folder <ExternalLink size={12} />
                          </a>
                        )}

                        <div className="editor-deliverable-form">
                          <label className="editor-inline-field">
                            <span>
                              <Link2 size={12} /> Draft / Final Render Link
                            </span>
                            <input
                              type="url"
                              className="input input-sm"
                              placeholder="https://drive.google.com/file/d/..."
                              value={getDraftValue(item, 'renderLink')}
                              disabled={busy}
                              onChange={(e) =>
                                setDraftField(
                                  item.id,
                                  'renderLink',
                                  e.target.value
                                )
                              }
                            />
                          </label>
                          <label className="editor-inline-field">
                            <span>Edit Notes</span>
                            <input
                              type="text"
                              className="input input-sm"
                              placeholder="Version notes, audio sync, export spec..."
                              value={getDraftValue(item, 'notes')}
                              disabled={busy}
                              onChange={(e) =>
                                setDraftField(item.id, 'notes', e.target.value)
                              }
                            />
                          </label>
                        </div>

                        <div className="editor-task-actions">
                          {item.status !== 'in_production' && (
                            <button
                              type="button"
                              className="btn btn-sm"
                              disabled={busy}
                              onClick={() =>
                                handleContentSubmit(
                                  item,
                                  'in_production',
                                  'Moved deliverable to Editing.'
                                )
                              }
                            >
                              <Scissors size={13} /> Start Editing
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-sm"
                            disabled={busy}
                            onClick={() =>
                              handleContentSubmit(
                                item,
                                item.status === 'planning'
                                  ? 'in_production'
                                  : item.status,
                                'Render link & notes saved.'
                              )
                            }
                          >
                            Save Draft
                          </button>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={busy}
                            onClick={() =>
                              handleContentSubmit(
                                item,
                                'smm_review',
                                'Submitted render link to SMM Review!'
                              )
                            }
                          >
                            <Send size={13} /> Submit to SMM Review
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </Card>
          </div>

          <Card
            className="editor-clients-panel"
            title="Assigned Clients"
            action={
              <span className="muted">
                {clients.length} client{clients.length === 1 ? '' : 's'}
              </span>
            }
          >
            {clients.length === 0 ? (
              <p className="empty">
                No clients have been assigned to you yet. Ask an administrator
                to add your client assignments.
              </p>
            ) : (
              <div className="editor-client-grid">
                {clients.map((client) => {
                  const clientProjects =
                    projectsByClient.get(String(client.id)) || [];
                  const active = clientProjects.filter((project) =>
                    ACTIVE_PROJECT_STATUSES.has(project.status)
                  ).length;
                  const completed = clientProjects.filter(
                    (project) => project.status === 'completed'
                  ).length;
                  return (
                    <Link
                      to={`/clients/${client.id}`}
                      className="editor-client-card"
                      key={client.id}
                    >
                      <span className="editor-client-card-top">
                        <span className="editor-client-code">
                          {client.clientCode || 'Client'}
                        </span>
                        <Pill map={CLIENT_STATUS} value={client.status} />
                      </span>
                      <strong>{client.name}</strong>
                      <span className="editor-client-counts">
                        <span>
                          <b>{clientProjects.length}</b> projects
                        </span>
                        <span>
                          <b>{active}</b> active
                        </span>
                        <span>
                          <b>{completed}</b> completed
                        </span>
                      </span>
                      <span className="editor-card-link">
                        Open client profile <span aria-hidden="true">→</span>
                      </span>
                    </Link>
                  );
                })}
              </div>
            )}
          </Card>

          <Card
            className="editor-projects-panel"
            title="Assigned Projects"
            action={
              <span className="muted">{visibleProjects.length} shown</span>
            }
          >
            <div className="editor-project-toolbar">
              <label className="editor-project-search">
                <Search size={15} aria-hidden="true" />
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search project, code, or client…"
                  aria-label="Search projects"
                />
              </label>
              <select
                className="select"
                value={clientFilter}
                onChange={(event) => setClientFilter(event.target.value)}
                aria-label="Filter by assigned client"
              >
                <option value="">All assigned clients</option>
                {clients.map((client) => (
                  <option key={client.id} value={client.id}>
                    {client.name}
                  </option>
                ))}
              </select>
              <select
                className="select"
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value)}
                aria-label="Filter project status"
              >
                <option value="all">All projects</option>
                <option value="in_progress">In Progress</option>
                <option value="in_review">Reviews & Revisions</option>
                <option value="completed">Completed</option>
                <option value="on_hold">On Hold</option>
              </select>
            </div>

            {visibleProjects.length === 0 ? (
              <p className="empty">
                {assignedProjects.length
                  ? 'No projects match your search and filters.'
                  : 'No projects are linked to your assigned clients yet.'}
              </p>
            ) : (
              <div className="editor-project-grid">
                {visibleProjects.map((project) => (
                  <ProjectCard key={project.id} project={project} />
                ))}
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
}

function ProjectCard({ project }) {
  const total = project.taskCount || 0;
  const completed = project.completedTaskCount || 0;
  const remaining = getOpenTaskCount(project);
  const statuses = Object.entries(project.taskStatusSummary || {}).filter(
    ([, count]) => count > 0
  );

  return (
    <Link to={`/projects/${project.id}`} className="editor-project-card">
      <span className="editor-project-card-top">
        <span className="editor-project-code">
          {project.projectCode || 'Project'}
        </span>
        <Pill map={EDITOR_PROJECT_STATUS} value={project.status} />
      </span>
      <strong className="editor-project-name">{project.name}</strong>
      <span className="editor-project-client">
        {project.client?.name || 'Unassigned client'}
      </span>
      <span className="editor-project-tags">
        <Pill map={PRIORITY} value={project.priority} />
        {project.department?.name && (
          <span className="editor-project-department">
            {project.department.name}
          </span>
        )}
      </span>
      <span className="editor-project-dates">
        <span>Start {formatDate(project.startDate)}</span>
        <span className={project.isOverdue ? 'is-overdue' : ''}>
          Due {formatDate(project.endDate)}
          {project.isOverdue ? ' · Overdue' : ''}
        </span>
      </span>
      <span className="editor-project-task-stats">
        <span>
          <b>{total}</b>
          <small>Total tasks</small>
        </span>
        <span>
          <b>{completed}</b>
          <small>Completed</small>
        </span>
        <span>
          <b>{remaining}</b>
          <small>Remaining</small>
        </span>
      </span>
      <span className="editor-task-status-summary">
        {statuses.length ? (
          statuses.map(([status, count]) => (
            <span
              key={status}
              className={`tone-${TASK_STATUS[status]?.tone || 'grey'}`}
            >
              <b>{count}</b> {TASK_STATUS[status]?.label || status}
            </span>
          ))
        ) : (
          <span>No tasks yet</span>
        )}
      </span>
      <span className="editor-project-team">
        <small>Assigned team</small>
        <span>
          {project.team?.length
            ? project.team.map((member) => member.name).join(', ')
            : 'No team members assigned'}
        </span>
      </span>
      <span className="editor-card-link">
        View project details <span aria-hidden="true">→</span>
      </span>
    </Link>
  );
}

function initials(name) {
  return String(name || 'Editor')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
}
