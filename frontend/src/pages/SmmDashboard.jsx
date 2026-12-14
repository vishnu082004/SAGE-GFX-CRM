import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Clock3,
  FolderKanban,
  Plus,
  RefreshCw,
  Scissors,
  ShieldAlert,
  Sparkles,
  WandSparkles,
} from 'lucide-react';

import dashboardApi from '../services/dashboardApi';
import projectsApi from '../services/projectsApi';
import { apiErrorMessage } from '../services/api';
import useAuth from '../hooks/useAuth';

function addDays(date, amount) {
  const value = new Date(`${date}T12:00:00`);
  value.setDate(value.getDate() + amount);
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
}

function localToday() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function formatName(name = '') {
  const [first = 'there', ...rest] = name.trim().split(/\s+/);
  return `${first.charAt(0).toLocaleUpperCase()}${first.slice(1)}${rest.length ? ` ${rest.join(' ')}` : ''}`;
}

export default function SmmDashboard() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [projects, setProjects] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [dashboard, projectResult] = await Promise.all([
        dashboardApi.smm(),
        projectsApi
          .list({ limit: 5, sortBy: 'updatedAt', sortDir: 'desc' })
          .catch(() => null),
      ]);
      setData(dashboard);
      setProjects(projectResult?.projects || []);
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not load your SMM dashboard.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const onFocus = () => load();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [load]);

  const dateKey = data?.today || localToday();
  const dateLabel = dateKey
    ? new Intl.DateTimeFormat('en', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      }).format(new Date(`${dateKey}T12:00:00`))
    : '';
  const counts = data?.counts || {};
  const checklist = data?.dailyChecklist || {
    activeClients: 0,
    completedClients: 0,
    completedActivities: 0,
    totalActivities: 0,
  };
  const checklistProgress = checklist.totalActivities
    ? Math.round(
        (checklist.completedActivities / checklist.totalActivities) * 100
      )
    : 0;
  const complete =
    counts.todayTotal > 0 && counts.scheduledToday === counts.todayTotal;
  const noticeText =
    data?.publishingNotification?.message ||
    (counts.todayTotal === 0
      ? 'No posts are scheduled for today.'
      : complete
        ? `All ${counts.scheduledToday} posts for today are scheduled and queued across channels.`
        : `${counts.scheduledToday} of ${counts.todayTotal} posts for today are scheduled and queued across channels.`);

  const summary = [
    ['pendingApproval', 'Pending approval', ShieldAlert],
    ['inProduction', 'In production', WandSparkles],
    ['scheduledToday', 'Scheduled today', CalendarClock],
    ['needsRevision', 'Needs revision', RefreshCw],
    ['totalOpen', 'Total open', Sparkles],
  ];

  const filters = [
    {
      label: 'Due today',
      count: counts.dueToday,
      to: `/tasks?mine=true&due=today`,
      icon: Clock3,
    },
    {
      label: 'High priority',
      count: counts.highPriority,
      to: '/tasks?mine=true&priority=high',
      icon: ShieldAlert,
    },
    {
      label: 'Upcoming · next 7 days',
      count: counts.upcoming,
      to: `/tasks?mine=true&dueFrom=${addDays(dateKey, 1)}&dueTo=${addDays(dateKey, 7)}`,
      icon: CalendarClock,
    },
    {
      label: 'Pending approval',
      count: counts.pendingApproval,
      to: '/content/approvals',
      icon: CheckCircle2,
    },
    {
      label: 'Recently published · last 7 days',
      count: counts.recentlyPublished,
      to: `/content/master?status=published`,
      icon: CheckCircle2,
    },
  ];

  return (
    <main className="page smm-dashboard" aria-busy={loading}>
      <header className="smm-heading">
        <div>
          <h1>
            {data?.greeting || 'Good morning'}, {formatName(user?.name)}
          </h1>
          <p>
            {dateLabel ? `${dateLabel} · ` : ''}Here is your social media queue
            and daily client checklist.
          </p>
        </div>
        <div className="smm-heading-actions">
          <Link to="/tasks/editor/create" className="btn btn-sm">
            <Plus size={14} /> Assign Editor Task
          </Link>
          <Link to="/tasks/daily-smm" className="btn btn-primary btn-sm">
            <ClipboardCheck size={14} /> Daily SMM Checklist
          </Link>
          <button
            type="button"
            className="btn btn-sm"
            onClick={load}
            disabled={loading}
            aria-label="Refresh dashboard"
          >
            <RefreshCw size={14} className={loading ? 'smm-spinning' : ''} />{' '}
            Refresh
          </button>
        </div>
      </header>

      {error ? (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      ) : (
        <>
          <div
            className={`smm-notice ${complete ? 'success' : counts.todayTotal ? 'info' : 'warning'}`}
            role="status"
          >
            {complete ? <CheckCircle2 size={15} /> : <Clock3 size={15} />}
            <span>{noticeText}</span>
          </div>

          <div className="smm-stats" aria-label="Content summary">
            {summary.map(([key, label, Icon]) => (
              <article className="smm-stat" key={key}>
                <strong>{loading ? '—' : (counts[key] ?? 0)}</strong>
                <span>{label}</span>
                <Icon size={15} aria-hidden="true" />
              </article>
            ))}
          </div>

          <nav className="smm-filters" aria-label="Quick content filters">
            {filters.map(({ label, count, to, icon: Icon }) => (
              <Link className="smm-filter" to={to} key={label}>
                <span>{label}</span>
                <b>{loading ? '—' : (count ?? 0)}</b>
                <Icon size={14} aria-hidden="true" />
              </Link>
            ))}
          </nav>

          <section className="smm-checklist-banner">
            <div className="smm-checklist-banner-copy">
              <div className="smm-checklist-banner-title">
                <ClipboardCheck size={16} />
                <strong>Today&apos;s Client Daily SMM Checklists</strong>
              </div>
              <p>
                {checklist.completedClients} of {checklist.activeClients} active
                clients completed today
                {' · '}
                {checklist.completedActivities} / {checklist.totalActivities}{' '}
                checklist activities done ({checklistProgress}%)
              </p>
              <div className="daily-smm-progress-track">
                <span style={{ width: `${checklistProgress}%` }} />
              </div>
            </div>
            <Link
              to={`/tasks/daily-smm?date=${dateKey}`}
              className="btn btn-sm"
            >
              Open Daily Checklists <ArrowRight size={14} />
            </Link>
          </section>

          <section className="smm-work-section">
            <div className="smm-section-heading">
              <h2>Your SMM tasks</h2>
              <Link to="/tasks?mine=true">View all</Link>
            </div>
            {data?.tasks?.length > 0 ? (
              <div className="smm-work-list">
                {data.tasks.map((task) => (
                  <Link
                    to={`/tasks/${task.id}`}
                    className="smm-work-row"
                    key={task.id}
                  >
                    <span>
                      <strong>{task.title}</strong>
                      <small>
                        {task.clientName ? `${task.clientName} · ` : ''}
                        {task.dueDate
                          ? `Due ${task.dueDate}`
                          : 'No due date'} ·{' '}
                        {String(task.status || '').replaceAll('_', ' ')}
                      </small>
                    </span>
                    <span className={`smm-priority ${task.priority}`}>
                      {task.priority}
                    </span>
                  </Link>
                ))}
              </div>
            ) : (
              <div className="smm-empty-box">
                No open SMM tasks assigned right now.
              </div>
            )}
          </section>

          <section className="smm-work-section">
            <div className="smm-section-heading">
              <h2>
                Video Editing Handoffs ({counts.activeEditorTasks ?? 0}
                {counts.pendingEditorReview
                  ? ` · ${counts.pendingEditorReview} ready for review`
                  : ''}
                )
              </h2>
              <Link to="/tasks">Manage editor tasks</Link>
            </div>
            {data?.editorTasks?.length > 0 ? (
              <div className="smm-work-list">
                {data.editorTasks.map((task) => (
                  <Link
                    to={`/tasks/${task.id}`}
                    className="smm-work-row"
                    key={task.id}
                  >
                    <span>
                      <strong>
                        <Scissors size={13} /> {task.title}
                      </strong>
                      <small>
                        {task.assignee?.name || 'Unassigned'}
                        {task.client?.name ? ` · ${task.client.name}` : ''}
                        {task.dueDate ? ` · Due ${task.dueDate}` : ''}
                        {` · ${String(task.status || '').replaceAll('_', ' ')}`}
                      </small>
                    </span>
                    <span
                      className={`smm-priority ${task.status === 'pending_approval' ? 'urgent' : task.priority}`}
                    >
                      {task.status === 'pending_approval'
                        ? 'review now'
                        : task.priority}
                    </span>
                  </Link>
                ))}
              </div>
            ) : (
              <div className="smm-empty-box">
                No active Video Editing handoffs yet.{' '}
                <Link to="/tasks/editor/create" className="link">
                  Assign an editor task →
                </Link>
              </div>
            )}
          </section>

          {projects.length > 0 && (
            <section className="smm-work-section">
              <div className="smm-section-heading">
                <h2>Projects</h2>
                <Link to="/projects">View all</Link>
              </div>
              <div className="smm-work-list">
                {projects.map((project) => (
                  <Link
                    to={`/projects/${project.id}`}
                    className="smm-work-row"
                    key={project.id}
                  >
                    <span>
                      <strong>
                        <FolderKanban size={14} /> {project.name}
                      </strong>
                      <small>
                        {project.client?.name || 'Project'} ·{' '}
                        {String(project.status || '').replaceAll('_', ' ')}
                      </small>
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </main>
  );
}
