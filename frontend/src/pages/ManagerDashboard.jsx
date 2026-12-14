import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  CheckCircle2,
  Clock3,
  FolderKanban,
  ListTodo,
  Plus,
  RefreshCw,
  Users,
} from 'lucide-react';

import api, { apiErrorMessage } from '../services/api';
import Card from '../components/Card';
import Pill from '../components/Pill';
import { TASK_STATUS, PRIORITY, PROJECT_STATUS } from '../constants/labels';
import { formatDate, formatDateTime } from '../utils/format';
import { Loading } from '../components/States';
import {
  AXIS,
  GRID,
  SERIES,
  tooltipStyle,
} from '../components/charts/chartTheme';
import useAuth from '../hooks/useAuth';

const KPI_ITEMS = [
  ['activeEmployees', 'Team members', Users, '/employees'],
  ['activeProjects', 'Active projects', FolderKanban, '/projects'],
  ['totalTasks', 'Total tasks', ListTodo, '/tasks'],
  ['inProgressTasks', 'In progress', Clock3, '/tasks?status=in_progress'],
  [
    'underReviewTasks',
    'Under review',
    CheckCircle2,
    '/tasks?status=pending_approval',
  ],
  ['completedTasks', 'Completed', CheckCircle2, '/tasks?status=completed'],
  ['overdueTasks', 'Overdue', AlertTriangle, '/tasks?overdue=true'],
  ['dueToday', 'Due today', Clock3, '/tasks?due=today'],
];

export default function ManagerDashboard() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData((await api.get('/dashboard/admin')).data.data);
    } catch (err) {
      setError(
        apiErrorMessage(err, 'Could not load your department dashboard.')
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const refreshOnFocus = () => load();
    window.addEventListener('focus', refreshOnFocus);
    return () => window.removeEventListener('focus', refreshOnFocus);
  }, [load]);

  if (!data && loading)
    return <Loading block label="Loading department dashboard…" />;

  return (
    <div className="admin-dashboard dashboard-page manager-dashboard">
      <div className="page-head">
        <div>
          <p className="eyebrow">Department control center</p>
          <h1>Welcome back, {user?.name?.split(' ')[0] || 'there'}</h1>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 14 }}>
            {data?.department?.name || 'Your department'}
            {data?.today ? ` · ${formatDate(data.today)}` : ''}
            {data?.generatedAt
              ? ` · updated ${formatDateTime(data.generatedAt)}`
              : ''}
          </p>
        </div>
        <div className="dashboard-actions">
          <Link to="/tasks?create=1" className="btn btn-primary">
            <Plus size={14} />
            New task
          </Link>
          <Link to="/employees" className="btn">
            Team directory
          </Link>
          <button
            type="button"
            className="btn"
            onClick={load}
            disabled={loading}
            aria-label="Refresh dashboard"
          >
            <RefreshCw size={14} className={loading ? 'spin' : ''} />
          </button>
        </div>
      </div>

      {error && (
        <div className="alert alert-error" role="alert">
          {error}
          <button type="button" className="btn btn-sm" onClick={load}>
            Retry
          </button>
        </div>
      )}
      {data && !data.department && (
        <div className="alert alert-warning" role="status">
          This Admin account is not assigned to a department yet. Ask an
          administrator to assign one.
        </div>
      )}

      {data?.department && (
        <>
          <div className="manager-dashboard-kpis">
            {KPI_ITEMS.map(([key, label, Icon, to]) => (
              <Link
                key={key}
                to={to}
                className={`manager-kpi-card${key === 'overdueTasks' && data.kpis[key] > 0 ? ' manager-kpi-danger' : ''}`}
              >
                <span className="manager-kpi-icon">
                  <Icon size={17} />
                </span>
                <span className="manager-kpi-label">{label}</span>
                <strong>{data.kpis[key] ?? 0}</strong>
                <span className="manager-kpi-link">
                  View details <span aria-hidden="true">→</span>
                </span>
              </Link>
            ))}
          </div>

          <div className="dashboard-grid manager-dashboard-grid">
            <Card
              title="Department attendance · last 7 days"
              action={
                <Link to="/employees" className="link">
                  View team →
                </Link>
              }
            >
              <ResponsiveContainer width="100%" height={240}>
                <BarChart
                  data={data.attendanceTrend || []}
                  margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke={GRID}
                    vertical={false}
                  />
                  <XAxis
                    dataKey="date"
                    tick={AXIS}
                    tickFormatter={(value) => value.slice(5)}
                    stroke={GRID}
                  />
                  <YAxis allowDecimals={false} tick={AXIS} stroke={GRID} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend />
                  <Bar
                    dataKey="present"
                    name="Team present"
                    fill={SERIES.open}
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </Card>

            <Card
              title={`Team workload (${data.team?.length || 0})`}
              action={
                <Link to="/employees" className="link">
                  Team directory →
                </Link>
              }
            >
              {data.team?.length ? (
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Employee</th>
                        <th>Open</th>
                        <th>Overdue</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.team.map((person) => (
                        <tr key={person.id}>
                          <td>
                            <Link
                              className="link"
                              to={`/tasks?assigneeId=${person.id}`}
                            >
                              {person.name}
                            </Link>
                            {person.designation && (
                              <div className="muted" style={{ fontSize: 12 }}>
                                {person.designation}
                              </div>
                            )}
                          </td>
                          <td>{person.openTasks}</td>
                          <td
                            className={
                              person.overdueTasks ? 'overdue-text' : ''
                            }
                          >
                            {person.overdueTasks}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="muted">
                  No active team members in this department.
                </p>
              )}
            </Card>

            <Card
              title={`Needs attention (${data.overdue?.length || 0})`}
              action={
                <Link to="/tasks?overdue=true" className="link">
                  All overdue →
                </Link>
              }
            >
              <TaskList
                tasks={data.overdue}
                empty="No overdue tasks in this department."
              />
            </Card>
            <Card
              title={`Due today (${data.dueToday?.length || 0})`}
              action={
                <Link to="/tasks?due=today" className="link">
                  Today's tasks →
                </Link>
              }
            >
              <TaskList tasks={data.dueToday} empty="Nothing is due today." />
            </Card>
            <Card
              title={`Awaiting review (${data.pendingApprovals?.length || 0})`}
              action={
                <Link to="/tasks?status=pending_approval" className="link">
                  Review tasks →
                </Link>
              }
            >
              <TaskList
                tasks={data.pendingApprovals}
                empty="No tasks are waiting for review."
              />
            </Card>
            <Card
              title="Active projects"
              action={
                <Link to="/projects" className="link">
                  All projects →
                </Link>
              }
            >
              {data.projects?.length ? (
                <ul className="list-plain">
                  {data.projects.map((project) => (
                    <li className="row-between" key={project.id}>
                      <span>
                        <Link className="link" to={`/projects/${project.id}`}>
                          {project.name}
                        </Link>
                        <span
                          className="muted"
                          style={{ display: 'block', fontSize: 12 }}
                        >
                          {project.client?.name || 'No client'} · due{' '}
                          {formatDate(project.endDate)}
                        </span>
                      </span>
                      <Pill map={PROJECT_STATUS} value={project.status} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">No department projects yet.</p>
              )}
            </Card>
          </div>
        </>
      )}
    </div>
  );
}

function TaskList({ tasks = [], empty }) {
  if (!tasks.length)
    return (
      <p className="muted" style={{ margin: 0 }}>
        {empty}
      </p>
    );
  return (
    <ul className="list-plain task-rows">
      {tasks.slice(0, 7).map((task) => (
        <li key={task.id}>
          <div className="row-between">
            <Link className="link" to={`/tasks/${task.id}`}>
              {task.title}
            </Link>
            <Pill map={TASK_STATUS} value={task.status} />
          </div>
          <div className="meta">
            {task.assignee?.name || 'Unassigned'} · {formatDate(task.dueDate)} ·{' '}
            <Pill map={PRIORITY} value={task.priority} />
          </div>
        </li>
      ))}
    </ul>
  );
}
