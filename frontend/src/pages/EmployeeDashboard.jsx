import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw, MessageSquare } from 'lucide-react';

import dashboardApi from '../services/dashboardApi';
import { apiErrorMessage } from '../services/api';
import useAuth from '../hooks/useAuth';
import { TASK_STATUS, PRIORITY } from '../constants/labels';
import { formatDate, toTimeInput } from '../utils/format';
import Pill from '../components/Pill';
import Card from '../components/Card';
import Stat from '../components/Stat';
import { Loading } from '../components/States';

/**
 * Employee dashboard — "What work do I need to complete today?"
 *
 * Shows only the signed-in user's own assigned tasks; the API decides that
 * (there is no user parameter to change). Task order within every section comes
 * from the API: priority, then due date, then due time.
 */
export default function EmployeeDashboard() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    setError(null);
    try {
      setData(await dashboardApi.me());
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not load your dashboard'));
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
    // Coming back to the tab after working elsewhere should not show stale work.
    const onFocus = () => load();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [load]);

  const firstName = user?.name?.split(' ')[0] || '';

  return (
    <div className="employee-dashboard dashboard-page">
      <div className="page-head">
        <div>
          <h1>
            {greeting()}, {firstName}
          </h1>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 14 }}>
            {data ? `${formatDate(data.today)} · ` : ''}Here is the work
            assigned to you.
          </p>
        </div>
        <button
          type="button"
          className="btn"
          onClick={load}
          disabled={refreshing}
          aria-label="Refresh dashboard"
        >
          <RefreshCw size={14} className={refreshing ? 'spin' : ''} />
          Refresh
        </button>
      </div>

      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}
      {!data && !error && <Loading block label="Loading your work…" />}

      {data && (
        <>
          <Headline summary={data.summary} />

          <div className="stats">
            <Stat value={data.summary.pending} label="Pending" />
            <Stat value={data.summary.inProgress} label="In progress" />
            <Stat value={data.summary.dueToday} label="Due today" />
            <Stat
              value={data.summary.overdue}
              label="Overdue"
              warn={data.summary.overdue > 0}
            />
            <Stat value={data.summary.total} label="Total open" />
          </div>

          <div className="dashboard-grid">
            <Section
              title="Overdue"
              section={data.overdue}
              tone="danger"
              empty="Nothing overdue. Nice."
              hideWhenEmpty
            />
            <Section
              title="Due today"
              section={data.dueToday}
              empty="Nothing is due today."
            />
            <Section
              title="High priority"
              section={data.highPriority}
              empty="No high or urgent tasks open."
            />
            <Section
              title={`Upcoming · next ${data.upcoming.days} days`}
              section={data.upcoming}
              empty="Nothing due in the next week."
            />
            <Section
              title="Pending"
              section={data.pending}
              empty="No pending tasks."
              showStatus
            />
            <Section
              title={`Recently completed · last ${data.recentlyCompleted.days} days`}
              section={data.recentlyCompleted}
              empty="Nothing completed this week yet."
              completed
            />
          </div>
        </>
      )}
    </div>
  );
}

/** One-line answer to the page's question, before the detail. */
function Headline({ summary }) {
  let text;
  if (summary.total === 0) text = 'You have no open tasks.';
  else if (summary.overdue > 0 && summary.dueToday > 0)
    text = `${summary.dueToday} task${plural(summary.dueToday)} due today and ${summary.overdue} overdue — start with the overdue ones.`;
  else if (summary.overdue > 0)
    text = `${summary.overdue} overdue task${plural(summary.overdue)} need${summary.overdue === 1 ? 's' : ''} attention.`;
  else if (summary.dueToday > 0)
    text = `${summary.dueToday} task${plural(summary.dueToday)} due today.`;
  else
    text = `Nothing is due today. ${summary.total} open task${plural(summary.total)} in total.`;

  const tone =
    summary.overdue > 0
      ? 'alert-error'
      : summary.dueToday > 0
        ? 'alert-info'
        : 'alert-success';
  return (
    <div className={`alert ${tone}`} role="status" style={{ fontSize: 14 }}>
      {text}
    </div>
  );
}

function Section({
  title,
  section,
  empty,
  tone,
  completed = false,
  showStatus = false,
  hideWhenEmpty = false,
}) {
  if (hideWhenEmpty && section.count === 0) return null;

  return (
    <Card
      className={tone === 'danger' ? 'card-danger' : ''}
      title={
        <span>
          {title}{' '}
          <span className="muted" style={{ fontWeight: 400 }}>
            ({section.count})
          </span>
        </span>
      }
    >
      {section.tasks.length === 0 ? (
        <p className="muted" style={{ margin: 0 }}>
          {empty}
        </p>
      ) : (
        <>
          <ul className="list-plain task-rows">
            {section.tasks.map((t) => (
              <TaskRow
                key={t.id}
                task={t}
                completed={completed}
                showStatus={showStatus}
              />
            ))}
          </ul>
          {section.count > section.tasks.length && (
            <p style={{ margin: '10px 0 0', fontSize: 13 }}>
              Showing {section.tasks.length} of {section.count}.{' '}
              <Link to="/tasks" className="link">
                See all tasks →
              </Link>
            </p>
          )}
        </>
      )}
    </Card>
  );
}

function TaskRow({ task, completed, showStatus }) {
  const context = [task.client?.name, task.project?.name]
    .filter(Boolean)
    .join(' · ');

  return (
    <li>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          gap: 10,
          alignItems: 'flex-start',
        }}
      >
        <div style={{ minWidth: 0 }}>
          <Link to={`/tasks/${task.id}`} className="link">
            {task.title}
          </Link>
          <div
            className="muted"
            style={{
              fontSize: 12,
              display: 'flex',
              gap: 8,
              flexWrap: 'wrap',
              marginTop: 2,
            }}
          >
            <span>{task.taskCode}</span>
            {context && <span>{context}</span>}
            {task.commentCount > 0 && (
              <span
                style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}
              >
                <MessageSquare size={11} /> {task.commentCount}
              </span>
            )}
          </div>
        </div>
        <div style={{ textAlign: 'right', flexShrink: 0 }}>
          {!completed && <Pill map={PRIORITY} value={task.priority} />}
          {(showStatus || completed) && (
            <div style={{ marginTop: completed ? 0 : 4 }}>
              <Pill map={TASK_STATUS} value={task.status} />
            </div>
          )}
          <div
            className="muted"
            style={{ fontSize: 12, marginTop: 4, whiteSpace: 'nowrap' }}
          >
            {completed
              ? `Done ${formatDate(task.completedAt)}`
              : task.dueDate
                ? `${formatDate(task.dueDate)}${task.dueTime ? ` · ${toTimeInput(task.dueTime)}` : ''}`
                : 'No due date'}
          </div>
        </div>
      </div>
    </li>
  );
}

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

const plural = (n) => (n === 1 ? '' : 's');
