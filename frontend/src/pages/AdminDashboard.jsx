import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  FolderKanban,
  Target,
  Award,
  Search,
  UsersRound,
} from 'lucide-react';
import api, { apiErrorMessage } from '../services/api';
import { formatDate, formatDateTime } from '../utils/format';
import Card from '../components/Card';
import { AXIS, GRID, tooltipStyle } from '../components/charts/chartTheme';
import { Loading } from '../components/States';
import useAuth from '../hooks/useAuth';

const COLORS = [
  '#5794e3',
  '#bc70eb',
  '#66c987',
  '#f5b957',
  '#ee7777',
  '#5cc5e8',
];

export default function AdminDashboard() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [department, setDepartment] = useState('');
  const [sort, setSort] = useState({ key: 'open', direction: 'desc' });
  const [page, setPage] = useState(1);
  const pageSize = 5;
  const load = useCallback(async () => {
    setError('');
    try {
      setData((await api.get('/dashboard/admin')).data.data);
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not load the dashboard'));
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  const k = data?.kpis;
  const people = useMemo(
    () =>
      [...(data?.employeeWorkload || [])]
        .filter(
          (p) =>
            (!department || p.department === department) &&
            (!search ||
              `${p.name} ${p.department || ''} ${p.designation || ''}`
                .toLowerCase()
                .includes(search.toLowerCase()))
        )
        .sort(
          (a, b) =>
            ((a[sort.key] ?? a.name) > (b[sort.key] ?? b.name) ? 1 : -1) *
            (sort.direction === 'asc' ? 1 : -1)
        ),
    [data, department, search, sort]
  );
  const pages = Math.max(1, Math.ceil(people.length / pageSize));
  const visible = people.slice((page - 1) * pageSize, page * pageSize);
  if (!data && !error) return <Loading block label="Loading dashboard…" />;
  if (error && !data) {
    return (
      <div className="admin-dashboard dashboard-page reference-dashboard">
        <div className="alert alert-error" role="alert">
          <span>{error}</span>
          <button type="button" className="btn btn-sm" onClick={load}>
            Retry
          </button>
        </div>
      </div>
    );
  }
  const depts = departmentCards(data?.departmentOverview || []);
  const workflow = [
    {
      stage: 'To Do',
      count: Math.max(0, k.pendingTasks - k.underReviewTasks),
      fill: '#858b99',
    },
    { stage: 'In Progress', count: k.inProgressTasks, fill: '#5a93e0' },
    { stage: 'Review', count: k.underReviewTasks, fill: '#f4b860' },
    { stage: 'Completed', count: k.completedTasks, fill: '#6fcf8a' },
  ];
  const overdue = data.overdueTaskRows || [];
  const greetingDate = new Date(`${data.today}T12:00:00`).toLocaleDateString(
    undefined,
    { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }
  );

  return (
    <div className="admin-dashboard dashboard-page reference-dashboard">
      {error && (
        <div className="alert alert-error" role="alert">
          {error}
          <button className="btn btn-sm" onClick={load}>
            Retry
          </button>
        </div>
      )}
      <header className="reference-dashboard-head">
        <div>
          <h1>Welcome back, {user?.name?.split(' ')[0] || 'there'}</h1>
          <p>{greetingDate} · Admin Control Center — Full Agency Oversight</p>
        </div>
        <div className="reference-dashboard-actions">
          <Link className="btn" to="/leads?create=1">
            <Target size={15} /> Add Lead
          </Link>
          <Link className="btn" to="/projects?create=1">
            <FolderKanban size={15} /> New Project
          </Link>
          <Link className="btn btn-primary" to="/performance">
            <Award size={15} /> Performance
          </Link>
        </div>
      </header>

      <section
        className="reference-kpis"
        aria-label="Agency key performance indicators"
      >
        <Metric
          value={k.activeEmployees}
          label="Active Employees"
          sub={`${k.workingNow} working now`}
          color="blue"
          to="/employees"
        />
        <Metric
          value={k.totalProjects}
          label="Total Projects"
          sub={`${k.completedProjects} completed`}
          color="purple"
          to="/projects"
        />
        <Metric
          value={k.activeProjects}
          label="Active Projects"
          sub={`${k.atRiskProjects} at risk`}
          color="blue"
          to="/projects"
        />
        <Metric
          value={k.totalTasks}
          label="Total Tasks"
          sub="Across scoped depts"
          color="purple"
          to="/tasks"
        />
        <Metric
          value={k.inProgressTasks}
          label="Tasks In Progress"
          sub="Active execution"
          color="blue"
          to="/tasks?status=in_progress"
        />
        <Metric
          value={k.underReviewTasks}
          label="Pending / Review"
          sub="Waiting for action"
          color="amber"
          to="/tasks?status=pending_approval"
        />
        <Metric
          value={k.completedTasks}
          label="Completed Tasks"
          sub={`${k.totalTasks ? Math.round((k.completedTasks / k.totalTasks) * 100) : 0}% completion`}
          color="green"
          to="/tasks?status=completed"
        />
        <Metric
          value={k.overdueTasks}
          label="Overdue Tasks"
          sub="Immediate attention"
          color="red"
          to="/tasks?overdue=true"
        />
      </section>

      <section className="department-performance reference-departments">
        <div className="dashboard-section-heading">
          <div>
            <h2>Department Performance</h2>
            <p>Task volume, completion, and overdue work across each team.</p>
          </div>
          <Link to="/departments" className="link">
            View all departments
          </Link>
        </div>
        <div className="department-performance-grid">
          {depts.map((d, i) => {
            const pct = d.totalTasks
              ? Math.round((d.completedTasks / d.totalTasks) * 100)
              : 0;
            const target = d.id
              ? `/departments?departmentId=${d.id}`
              : '/departments';
            return (
              <Link
                to={target}
                className="department-performance-card"
                key={d.key}
                style={{ '--dept-accent': COLORS[i % COLORS.length] }}
              >
                <div className="department-performance-top">
                  <strong>{d.short}</strong>
                  <span>{d.employees} Members</span>
                </div>
                <h3>{d.name}</h3>
                <div className="department-performance-metrics">
                  <span>
                    <strong>{d.totalTasks}</strong>
                    <small>Total</small>
                  </span>
                  <span>
                    <strong>{d.inProgress}</strong>
                    <small>Active</small>
                  </span>
                  <span>
                    <strong>{d.completedTasks}</strong>
                    <small>Done</small>
                  </span>
                  <span className={d.overdue ? 'has-overdue' : ''}>
                    <strong>{d.overdue}</strong>
                    <small>Late</small>
                  </span>
                </div>
                <div className="department-completion">
                  <span>Completion</span>
                  <strong>{pct}%</strong>
                  <i>
                    <b style={{ width: `${pct}%` }} />
                  </i>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      <div className="dashboard-workflow-grid reference-workflow">
        <Card
          title="Task Workflow Pipeline"
          action={
            <Link to="/tasks" className="link">
              Open Tasks
            </Link>
          }
        >
          <p className="dashboard-section-intro">
            To Do → In Progress → Review → Completed
          </p>
          <div className="workflow-chart">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={workflow}
                margin={{ top: 8, right: 10, left: -15, bottom: 0 }}
              >
                <CartesianGrid
                  stroke={GRID}
                  strokeDasharray="3 3"
                  vertical={false}
                />
                <XAxis
                  dataKey="stage"
                  tick={AXIS}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={AXIS}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar dataKey="count" name="Tasks" radius={[6, 6, 0, 0]}>
                  {workflow.map((r) => (
                    <Cell key={r.stage} fill={r.fill} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card
          title="⚠ Priority Alerts"
          action={
            <span className="reference-overdue-count">
              {k.overdueTasks} Overdue
            </span>
          }
        >
          <div className="reference-alerts">
            {overdue.slice(0, 2).map((task) => (
              <Link
                className="reference-alert reference-alert-danger"
                key={task.id}
                to={`/tasks/${task.id}`}
              >
                <strong>{task.title}</strong>
                <span>
                  Overdue · Due {formatDate(task.dueDate)} ·{' '}
                  {task.assignee?.name || 'Unassigned'}
                </span>
              </Link>
            ))}
            {!overdue.length && (
              <div className="reference-alert">
                <strong>No overdue tasks</strong>
                <span>All open task deadlines are on track.</span>
              </div>
            )}
            {(data.pendingApprovals?.tasks || []).slice(0, 1).map((task) => (
              <Link
                className="reference-alert"
                key={`review-${task.id}`}
                to={`/tasks/${task.id}`}
              >
                <b>Pending Review</b>
                <span>{task.title} awaiting review</span>
              </Link>
            ))}
            {!(data.pendingApprovals?.tasks || []).length && (
              <Link className="reference-alert" to="/content/approvals">
                <b>Pending Review</b>
                <span>
                  {k.pendingApprovalContent} content item(s) awaiting review
                </span>
              </Link>
            )}
          </div>
        </Card>
      </div>

      <Card
        title={
          <span className="monitoring-title">
            <span className="monitoring-title-icon">
              <UsersRound size={17} aria-hidden="true" />
            </span>
            <span>Employee Work Monitoring</span>
          </span>
        }
        className="reference-monitoring"
        action={
          <div className="reference-monitoring-filters">
            <label>
              <Search size={16} aria-hidden="true" />
              <input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search employee…"
                aria-label="Search employee"
              />
            </label>
            <select
              value={department}
              onChange={(e) => {
                setDepartment(e.target.value);
                setPage(1);
              }}
              aria-label="Filter department"
            >
              <option value="">All departments</option>
              {(data.departmentOverview || [])
                .filter((d) => d.id != null)
                .map((d) => (
                  <option key={d.id} value={d.name}>
                    {d.name}
                  </option>
                ))}
            </select>
          </div>
        }
      >
        <p className="monitoring-subtitle">
          Employee workloads, task progress, and attendance status
        </p>
        <div className="table-wrap">
          <table className="table reference-monitoring-table">
            <thead>
              <tr>
                {[
                  ['name', 'EMPLOYEE'],
                  ['department', 'DEPARTMENT'],
                  ['open', 'ASSIGNED'],
                  ['inProgress', 'IN PROGRESS'],
                  ['completed', 'COMPLETED'],
                  ['overdue', 'OVERDUE'],
                ].map(([field, label]) => {
                  const SortIcon =
                    sort.key !== field
                      ? ArrowUpDown
                      : sort.direction === 'asc'
                        ? ArrowUp
                        : ArrowDown;
                  return (
                    <th
                      key={field}
                      aria-sort={
                        sort.key === field
                          ? sort.direction === 'asc'
                            ? 'ascending'
                            : 'descending'
                          : undefined
                      }
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setSort((s) => ({
                            key: field,
                            direction:
                              s.key === field && s.direction === 'desc'
                                ? 'asc'
                                : 'desc',
                          }))
                        }
                      >
                        {label}
                        <SortIcon size={13} aria-hidden="true" />
                      </button>
                    </th>
                  );
                })}
                <th>STATUS</th>
                <th>ACTION</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((p) => (
                <tr key={p.id}>
                  <td>
                    <Link
                      to={`/tasks?assigneeId=${p.id}`}
                      className="employee-cell"
                    >
                      <span className="employee-avatar">
                        {p.name
                          .split(/\s+/)
                          .map((n) => n[0])
                          .slice(0, 2)
                          .join('')}
                      </span>
                      <span>
                        <strong>{p.name}</strong>
                        <small>{p.designation || 'Team member'}</small>
                      </span>
                    </Link>
                  </td>
                  <td>{p.department || '—'}</td>
                  <td>{p.open}</td>
                  <td>{p.inProgress}</td>
                  <td>{p.completed}</td>
                  <td className={p.overdue ? 'overdue-text' : ''}>
                    {p.overdue}
                  </td>
                  <td>
                    <span
                      className={`attendance-state ${p.attendanceStatus === 'Working' ? 'is-working' : ''}`}
                    >
                      {p.attendanceStatus || 'Not checked in'}
                    </span>
                  </td>
                  <td>
                    <Link className="link" to={`/tasks?assigneeId=${p.id}`}>
                      Inspect
                    </Link>
                  </td>
                </tr>
              ))}
              {!visible.length && (
                <tr>
                  <td colSpan="8" className="empty">
                    No employees match these filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="reference-pagination">
          <span>
            Showing {people.length ? (page - 1) * pageSize + 1 : 0}–
            {Math.min(page * pageSize, people.length)} of {people.length}{' '}
            employees
          </span>
          <div>
            <button disabled={page <= 1} onClick={() => setPage(page - 1)}>
              Prev
            </button>
            <b>
              {page} / {pages}
            </b>
            <button disabled={page >= pages} onClick={() => setPage(page + 1)}>
              Next
            </button>
          </div>
        </div>
      </Card>

      <div className="reference-bottom-grid">
        <Card
          title="Project Monitoring"
          action={
            <Link to="/projects" className="link">
              All
            </Link>
          }
        >
          <div className="reference-project-list">
            {(data.projectMonitoring || []).map((project) => (
              <Link
                to={`/projects/${project.id}`}
                className="reference-project"
                key={project.id}
              >
                <div>
                  <strong>{project.name}</strong>
                  <span className={`project-status status-${project.status}`}>
                    {project.status.replaceAll('_', ' ')}
                  </span>
                </div>
                <p>
                  {project.client || 'No client'}
                  {project.endDate
                    ? ` · Due ${formatDate(project.endDate)}`
                    : ''}
                </p>
                <i>
                  <b style={{ width: `${project.progress}%` }} />
                </i>
              </Link>
            ))}
            {!data.projectMonitoring?.length && (
              <p className="muted">No active projects to monitor.</p>
            )}
          </div>
        </Card>
        <Card
          title="7-Day Attendance Trend"
          action={
            <Link to="/attendance" className="link">
              Details
            </Link>
          }
        >
          <div className="reference-line-chart">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={data.attendanceTrend || []}
                margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
              >
                <CartesianGrid
                  stroke={GRID}
                  strokeDasharray="3 3"
                  vertical={false}
                />
                <XAxis
                  dataKey="date"
                  tick={AXIS}
                  tickFormatter={(v) =>
                    new Date(`${v}T12:00:00`).toLocaleDateString(undefined, {
                      weekday: 'short',
                    })
                  }
                  axisLine={false}
                />
                <YAxis allowDecimals={false} tick={AXIS} axisLine={false} />
                <Tooltip contentStyle={tooltipStyle} />
                <Area
                  dataKey="present"
                  name="Employees present"
                  type="monotone"
                  stroke="#69cf8c"
                  fill="#69cf8c"
                  fillOpacity={0.12}
                />
                <Line
                  dataKey="missedLogout"
                  name="Missed logout"
                  type="monotone"
                  stroke="#f5b957"
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card
          title="Recent Activity"
          action={
            <Link to="/activity-logs" className="link">
              Full Log
            </Link>
          }
        >
          <ul className="reference-activity">
            {(data.recentActivity || []).slice(0, 6).map((a) => (
              <li key={a.id}>
                <i />
                <div>
                  <p>
                    <strong>{a.userName || 'System'}</strong>{' '}
                    {a.action || 'updated a record'}
                  </p>
                  <span>
                    {a.description ||
                      `${a.entity_type || 'Record'} ${a.entity_id || ''}`}
                  </span>
                  <small>{formatDateTime(a.createdAt)}</small>
                </div>
              </li>
            ))}
            {!data.recentActivity?.length && (
              <li className="muted">No recent activity.</li>
            )}
          </ul>
        </Card>
      </div>
    </div>
  );
}

function Metric({ value, label, sub, color, to }) {
  return (
    <Link to={to} className={`reference-metric accent-${color}`}>
      <strong>{value}</strong>
      <span>{label}</span>
      <small>{sub}</small>
    </Link>
  );
}

function departmentCards(rows) {
  const catalog = [
    { match: 'smm', short: 'SMM', title: 'Social Media Marketing' },
    { match: 'seo', short: 'SEO', title: 'Search Engine Optimization' },
    { match: 'web development', short: 'WEB', title: 'Web Development' },
    { match: 'videography', short: 'VDO', title: 'Videography & Shoots' },
    { match: 'video editing', short: 'EDT', title: 'Video Editing & Post' },
  ];
  return catalog
    .map((spec) => {
      const row = rows.find(
        (d) =>
          d.id != null &&
          String(d.name || '')
            .trim()
            .toLowerCase() === spec.match
      );
      if (!row) return null;
      return {
        id: row.id,
        key: spec.short,
        short: spec.short,
        name: spec.title,
        employees: row.employees || 0,
        totalTasks: row.totalTasks || 0,
        inProgress: row.inProgress || 0,
        completedTasks: row.completedTasks || 0,
        overdue: row.overdue || 0,
      };
    })
    .filter(Boolean);
}
