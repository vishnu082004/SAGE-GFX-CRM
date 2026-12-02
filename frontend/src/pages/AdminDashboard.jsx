import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from 'recharts';

import api, { apiErrorMessage } from '../services/api';
import { TASK_STATUS, PRIORITY, PROJECT_STATUS, CONTENT_STAGE } from '../constants/labels';
import { formatDate, formatDateTime } from '../utils/format';
import Pill from '../components/Pill';
import Card from '../components/Card';
import { SERIES, AXIS, GRID, tooltipStyle } from '../components/charts/chartTheme';
import { Loading } from '../components/States';
import ContentManagementOverview from '../components/dashboard/ContentManagementOverview';

/**
 * Admin dashboard. Every number comes from GET /api/dashboard/admin, which
 * computes it from the database on each request — nothing here is hardcoded.
 */
export default function AdminDashboard() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData((await api.get('/dashboard/admin')).data.data);
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not load the dashboard'));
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

  const k = data?.kpis;

  return (
    <div className="admin-dashboard dashboard-page">
      <div className="page-head">
        <div>
          <h1>Dashboard</h1>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 14 }}>
            {data ? `${formatDate(data.today)} · updated ${formatDateTime(data.generatedAt)}` : 'Organisation overview'}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <Link to="/my-work" className="btn">My work</Link>
          <button type="button" className="btn" onClick={load} disabled={loading} aria-label="Refresh">
            <RefreshCw size={14} className={loading ? 'spin' : ''} />
          </button>
        </div>
      </div>

      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {!data && !error && <Loading block label="Loading dashboard…" />}

      {data && (
        <>
          <ContentManagementOverview />
          <div className="kpi-grid">
            <Kpi label="Total clients" value={k.totalClients} sub={`${k.activeClients} active`} to="/clients" />
            <Kpi label="Active projects" value={k.activeProjects} to="/projects" />
            <Kpi label="Completed projects" value={k.completedProjects} to="/projects" />
            <Kpi label="Total tasks" value={k.totalTasks} to="/tasks" />
            <Kpi label="Pending tasks" value={k.pendingTasks} to="/tasks" />
            <Kpi label="Overdue tasks" value={k.overdueTasks} tone={k.overdueTasks ? 'danger' : ''} to="/tasks" />
            <Kpi label="Due today" value={k.tasksDueToday} tone={k.tasksDueToday ? 'warn' : ''} to="/tasks" />
            <Kpi label="Pending approvals" value={k.pendingApprovals} sub={`${k.pendingApprovalTasks} tasks · ${k.pendingApprovalContent} content`} />
            <Kpi label="Active employees" value={k.activeEmployees} to="/employees" />
          </div>

          <div className="dashboard-grid">
            <Card title={`Today's tasks (${data.todaysTasks.count})`}>
              <TaskList tasks={data.todaysTasks.tasks} empty="Nothing is due today." />
            </Card>

            <Card title="Upcoming deadlines">
              <h3 className="section-title">Tasks · next {data.upcomingDeadlines.days} days</h3>
              <TaskList tasks={data.upcomingDeadlines.tasks} empty="No task deadlines this week." showDate />
              <h3 className="section-title" style={{ marginTop: 14 }}>Projects · next {data.upcomingDeadlines.projectDays} days</h3>
              {data.upcomingDeadlines.projects.length === 0 ? (
                <p className="muted" style={{ margin: 0 }}>No project end dates coming up.</p>
              ) : (
                <ul className="list-plain">
                  {data.upcomingDeadlines.projects.map((p) => (
                    <li key={p.id} className="row-between">
                      <span>
                        <Link to={`/projects/${p.id}`} className="link">{p.name}</Link>
                        <span className="muted" style={{ fontSize: 12 }}> · {p.client.name}</span>
                      </span>
                      <span style={{ whiteSpace: 'nowrap' }}><Pill map={PROJECT_STATUS} value={p.status} /> <span className="muted" style={{ fontSize: 12 }}>{formatDate(p.endDate)}</span></span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card title={`Pending approvals (${k.pendingApprovals})`}>
              {data.pendingApprovals.tasks.length === 0 && data.pendingApprovals.content.length === 0 ? (
                <p className="muted" style={{ margin: 0 }}>Nothing is waiting for approval.</p>
              ) : (
                <ul className="list-plain">
                  {data.pendingApprovals.tasks.map((t) => (
                    <li key={`t${t.id}`} className="row-between">
                      <span>
                        <Link to={`/tasks/${t.id}`} className="link">{t.title}</Link>
                        <span className="muted" style={{ fontSize: 12 }}> · task · {t.assignee?.name || 'Unassigned'}</span>
                      </span>
                      <span className="muted" style={{ fontSize: 12, whiteSpace: 'nowrap' }}>waiting since {formatDate(t.updatedAt)}</span>
                    </li>
                  ))}
                  {data.pendingApprovals.content.map((c, i) => (
                    // No content id exists in this payload; the list position is the key.
                    <li key={`c${i}`} className="row-between">
                      <span>
                        <Link to="/content" className="link">{c.topic}</Link>
                        <span className="muted" style={{ fontSize: 12 }}> · content · {c.client?.name || '—'}</span>
                      </span>
                      <Pill map={CONTENT_STAGE} value={c.status} />
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card title="Recent activity" action={<Link to="/activity-logs" className="link" style={{ fontSize: 13 }}>All activity →</Link>}>
              {data.recentActivity.length === 0 ? (
                <p className="muted" style={{ margin: 0 }}>No activity yet.</p>
              ) : (
                <ul className="list-plain timeline">
                  {data.recentActivity.map((a) => (
                    <li key={a.id}>
                      <span style={{ fontSize: 13 }}>{a.description || a.label}</span>
                      <span className="meta">{a.user?.name || 'System'} · {formatDateTime(a.createdAt)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          <Card title="Department overview" className="mt-16 dashboard-department-card">
            <p className="dashboard-section-intro">Compare team size, task progress, and deadlines across departments.</p>
            <DepartmentChart rows={data.departmentOverview} />
            <div className="table-wrap dashboard-overview-table">
              <table className="table dashboard-data-table dashboard-data-table--department">
                <thead>
                  <tr><th>Department</th><th>Employees</th><th>Total tasks</th><th>Pending tasks</th><th>Completed tasks</th><th>Open tasks</th><th>In progress</th><th>Overdue</th><th>Due today</th><th>Completed this month</th><th>Active projects</th></tr>
                </thead>
                <tbody>
                  {data.departmentOverview.map((d) => (
                    <tr key={d.id ?? 'none'}>
                      <td style={{ fontWeight: 600 }}>{d.name}</td>
                      <td>{d.employees}</td>
                      <td>{d.totalTasks}</td>
                      <td>{d.pendingTasks}</td>
                      <td>{d.completedTasks}</td>
                      <td>{d.openTasks}</td>
                      <td>{d.inProgress}</td>
                      <td className={d.overdue ? 'overdue-text' : ''}>{d.overdue}</td>
                      <td>{d.dueToday}</td>
                      <td>{d.completedThisMonth}</td>
                      <td>{d.activeProjects}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="muted dashboard-helper">
              A task counts towards its own department, or its assignee's department when it has none.
            </p>
          </Card>

          <Card title="Employee workload" className="mt-16">
            <WorkloadChart rows={data.employeeWorkload.filter((e) => e.open > 0).slice(0, 15)} />
            <div className="table-wrap" style={{ marginTop: 12 }}>
              <table className="table dashboard-data-table dashboard-data-table--workload">
                <thead>
                  <tr><th>Employee</th><th>Department</th><th>Open</th><th>Pending</th><th>In progress</th><th>Overdue</th><th>Due today</th><th>Completed this month</th></tr>
                </thead>
                <tbody>
                  {data.employeeWorkload.map((e) => (
                    <tr key={e.id}>
                      <td>
                        <Link to={`/tasks?assigneeId=${e.id}`} className="link">{e.name}</Link>
                        {e.designation && <div className="muted" style={{ fontSize: 12 }}>{e.designation}</div>}
                      </td>
                      <td className="muted">{e.department || '—'}</td>
                      <td style={{ fontWeight: 600 }}>{e.open}</td>
                      <td>{e.pending}</td>
                      <td>{e.inProgress}</td>
                      <td className={e.overdue ? 'overdue-text' : ''}>{e.overdue}</td>
                      <td>{e.dueToday}</td>
                      <td>{e.completedThisMonth}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {(data.unassignedOpenTasks > 0 || data.openTasksOnInactiveEmployees > 0) && (
              <p className="muted" style={{ fontSize: 12, margin: '8px 0 0' }}>
                Not shown above: {data.unassignedOpenTasks} unassigned open task(s)
                {data.openTasksOnInactiveEmployees > 0 && `, ${data.openTasksOnInactiveEmployees} open task(s) assigned to inactive employees`}.
              </p>
            )}
          </Card>
        </>
      )}
    </div>
  );
}

function Kpi({ label, value, sub, tone = '', to }) {
  const body = (
    <>
      <div className="kpi-value">{value}</div>
      <div className="kpi-label">{label}</div>
      {sub && <div className="kpi-sub">{sub}</div>}
    </>
  );
  return to ? (
    <Link to={to} className={`kpi kpi-${tone}`}>{body}</Link>
  ) : (
    <div className={`kpi kpi-${tone}`}>{body}</div>
  );
}

function TaskList({ tasks, empty, showDate = false }) {
  if (!tasks.length) return <p className="muted" style={{ margin: 0 }}>{empty}</p>;
  return (
    <ul className="list-plain">
      {tasks.map((t) => (
        <li key={t.id} className="row-between">
          <span style={{ minWidth: 0 }}>
            <Link to={`/tasks/${t.id}`} className="link">{t.title}</Link>
            <span className="muted" style={{ fontSize: 12 }}>
              {' · '}{t.assignee?.name || 'Unassigned'}{t.client ? ` · ${t.client.name}` : ''}
            </span>
          </span>
          <span style={{ whiteSpace: 'nowrap' }}>
            <Pill map={PRIORITY} value={t.priority} />{' '}
            {showDate ? <span className="muted" style={{ fontSize: 12 }}>{formatDate(t.dueDate)}</span> : <Pill map={TASK_STATUS} value={t.status} />}
          </span>
        </li>
      ))}
    </ul>
  );
}

function DepartmentChart({ rows }) {
  const chartRows = rows.filter((d) => d.openTasks || d.completedThisMonth);
  if (!chartRows.length) return <p className="muted" style={{ margin: 0 }}>No open or recently completed tasks to chart.</p>;
  return (
    <div className="dashboard-chart department-chart" style={{ width: '100%', height: 260 }}>
      <ResponsiveContainer>
        <BarChart data={chartRows} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis dataKey="name" tick={AXIS} stroke={GRID} interval={0} angle={chartRows.length > 5 ? -20 : 0} textAnchor={chartRows.length > 5 ? 'end' : 'middle'} height={chartRows.length > 5 ? 60 : 30} />
          <YAxis allowDecimals={false} tick={AXIS} stroke={GRID} />
          <Tooltip {...tooltipStyle} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="openTasks" name="Open" fill={SERIES.open} radius={[4, 4, 0, 0]} />
          <Bar dataKey="overdue" name="Overdue" fill={SERIES.overdue} radius={[4, 4, 0, 0]} />
          <Bar dataKey="completedThisMonth" name="Completed this month" fill={SERIES.completed} radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function WorkloadChart({ rows }) {
  if (!rows.length) return <p className="muted" style={{ margin: 0 }}>No open tasks assigned to anyone.</p>;
  // Stack segments must not overlap, or the bar would exceed the real total:
  // an overdue task can also be in progress. Overdue ⊂ open, so split open work
  // into overdue and on-track only; the table below shows the other measures.
  const data = rows.map((e) => ({ name: e.name, overdue: e.overdue, onTrack: e.open - e.overdue }));
  return (
    <div style={{ width: '100%', height: Math.max(180, rows.length * 30 + 50) }}>
      <ResponsiveContainer>
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 12, left: 8, bottom: 0 }}>
          <CartesianGrid stroke={GRID} horizontal={false} />
          <XAxis type="number" allowDecimals={false} tick={AXIS} stroke={GRID} />
          <YAxis type="category" dataKey="name" width={130} tick={AXIS} stroke={GRID} />
          <Tooltip {...tooltipStyle} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="overdue" stackId="w" name="Overdue" fill={SERIES.overdue} />
          <Bar dataKey="onTrack" stackId="w" name="Open, on track" fill={SERIES.open} radius={[0, 4, 4, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
