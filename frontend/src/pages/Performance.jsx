import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Search } from 'lucide-react';
import {
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
} from 'recharts';

import reportsApi from '../services/reportsApi';
import attendanceApi from '../services/attendanceApi';
import { apiErrorMessage } from '../services/api';
import { currentMonth, formatDate } from '../utils/format';
import { tooltipStyle } from '../components/charts/chartTheme';

const COLORS = ['#70ca8b', '#5d95df', '#f1b65d', '#d17df0'];
const rating = (score) =>
  score >= 85 ? 'Excellent' : score >= 75 ? 'Good' : 'Needs Focus';
const rateClass = (score) =>
  score >= 85 ? 'excellent' : score >= 75 ? 'good' : 'focus';

function PerformanceChart({ title, subtitle, data, empty }) {
  const rows = data.filter((row) => row.value > 0);
  return (
    <section className="card performance-reference-chart">
      <header>
        <h2>{title}</h2>
        {subtitle && <p>{subtitle}</p>}
      </header>
      {rows.length ? (
        <ResponsiveContainer width="100%" height={260}>
          <PieChart>
            <Pie
              data={rows}
              dataKey="value"
              nameKey="name"
              innerRadius={54}
              outerRadius={91}
              paddingAngle={2}
            >
              {rows.map((row, index) => (
                <Cell key={row.name} fill={COLORS[index % COLORS.length]} />
              ))}
            </Pie>
            <Tooltip {...tooltipStyle} />
            <Legend />
          </PieChart>
        </ResponsiveContainer>
      ) : (
        <p className="muted performance-chart-empty">{empty}</p>
      )}
    </section>
  );
}

export default function Performance() {
  const [month, setMonth] = useState(currentMonth());
  const [departmentId, setDepartmentId] = useState('');
  const [search, setSearch] = useState('');
  const [data, setData] = useState(null);
  const [selected, setSelected] = useState(null);
  const [attendance, setAttendance] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    reportsApi
      .performance({ month, ...(departmentId ? { departmentId } : {}) })
      .then((result) => {
        if (active) setData(result);
      })
      .catch((err) => {
        if (active) {
          setData(null);
          setError(apiErrorMessage(err, 'Could not load employee performance'));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [month, departmentId]);

  const employees = data?.employeesData || [];
  useEffect(() => {
    if (!selected || !data) return;
    const refreshed = employees.find(
      (row) => row.employee.id === selected.employee.id
    );
    if (refreshed) setSelected(refreshed);
    else setSelected(null);
  }, [data, employees, selected]);
  const visible = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return employees.filter(
      (row) =>
        !query ||
        `${row.employee.name} ${row.employee.designation || ''} ${row.employee.department || ''}`
          .toLocaleLowerCase()
          .includes(query)
    );
  }, [employees, search]);
  const tierData = useMemo(
    () => [
      {
        name: 'Excellent (85–100)',
        value: employees.filter((row) => row.total && row.score >= 85).length,
      },
      {
        name: 'Good (75–84)',
        value: employees.filter(
          (row) => row.total && row.score >= 75 && row.score < 85
        ).length,
      },
      {
        name: 'Needs Focus (<75)',
        value: employees.filter((row) => row.total && row.score < 75).length,
      },
    ],
    [employees]
  );
  const departmentData = (data?.teams || [])
    .filter((team) => team.averageScore !== null)
    .map((team) => ({ name: team.name, value: team.averageScore }));

  useEffect(() => {
    let active = true;
    if (!selected) {
      setAttendance(null);
      return undefined;
    }
    attendanceApi
      .userMonth(selected.employee.id, month)
      .then((result) => {
        if (active) setAttendance(result);
      })
      .catch(() => {
        if (active) setAttendance(null);
      });
    return () => {
      active = false;
    };
  }, [selected, month]);

  function attendanceRate() {
    const summary = attendance?.summary;
    const assessed = (summary?.presentDays || 0) + (summary?.absentDays || 0);
    return assessed
      ? `${Math.round((summary.presentDays * 100) / assessed)}%`
      : '—';
  }

  const scoreBreakdownData = selected
    ? [
        {
          name: 'Task Completion',
          value: selected.total ? Math.round(selected.completionRate * 0.6) : 0,
        },
        {
          name: 'On-Time Delivery',
          value: selected.total
            ? Math.round(selected.punctualityRate * 0.4)
            : 0,
        },
        { name: 'Gap to 100', value: Math.max(0, 100 - selected.score) },
      ]
    : [];
  const deliverablesData = selected
    ? [
        { name: 'Projects Completed', value: selected.projectsCompleted || 0 },
        { name: 'Tasks Completed', value: selected.completed },
        {
          name: 'Active Tasks',
          value: Math.max(0, selected.total - selected.completed),
        },
      ]
    : [];

  return (
    <main className="page performance-page performance-reference-page">
      <div className="page-head performance-reference-head">
        <div>
          {selected && (
            <button
              type="button"
              className="performance-back-link"
              onClick={() => setSelected(null)}
            >
              <ArrowLeft size={15} /> Back to all employees
            </button>
          )}
          {!selected && (
            <>
              <h1>Employee Performance</h1>
              <p className="muted">
                Overall monthly performance score out of 100 · Click any
                employee to inspect full monthly projects &amp; tasks details
              </p>
            </>
          )}
        </div>
        <label className="performance-month-select">
          Month:{' '}
          <input
            type="month"
            className="input"
            value={month}
            onChange={(event) =>
              event.target.value && setMonth(event.target.value)
            }
            aria-label="Performance month"
          />
        </label>
      </div>
      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}
      {loading && (
        <div className="muted" role="status">
          Loading monthly performance…
        </div>
      )}

      {data && !selected && (
        <>
          <div className="performance-reference-filters">
            <label className="performance-search">
              <Search size={16} />
              <input
                className="input"
                type="search"
                placeholder="Search employee..."
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>
            <select
              className="select"
              value={departmentId}
              onChange={(event) => setDepartmentId(event.target.value)}
              aria-label="Filter by department"
            >
              <option value="">All Departments</option>
              {data.teams.map((team) => (
                <option key={team.id} value={team.id}>
                  {team.name}
                </option>
              ))}
            </select>
          </div>
          <section className="table-wrap performance-reference-table-wrap">
            <table className="table performance-reference-table">
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Department</th>
                  <th>Projects Completed</th>
                  <th>Tasks Completed</th>
                  <th>On-Time Rate</th>
                  <th>Overall Score (/100)</th>
                  <th>Rating</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((row) => (
                  <tr
                    key={row.employee.id}
                    tabIndex={0}
                    onClick={() => setSelected(row)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        setSelected(row);
                      }
                    }}
                  >
                    <td>
                      <span className="performance-employee-cell">
                        <span className="performance-avatar">
                          {row.employee.name
                            .split(/\s+/)
                            .map((part) => part[0])
                            .slice(0, 2)
                            .join('')
                            .toUpperCase()}
                        </span>
                        <span>
                          <strong>{row.employee.name}</strong>
                          <small>
                            {row.employee.designation || 'Employee'}
                          </small>
                        </span>
                      </span>
                    </td>
                    <td>{row.employee.department || '—'}</td>
                    <td className="performance-project-count">
                      {row.projectsCompleted || 0}
                    </td>
                    <td className="performance-task-count">{row.completed}</td>
                    <td>{row.punctualityRate}%</td>
                    <td>
                      <span className="performance-score-cell">
                        <i>
                          <b style={{ width: `${row.score}%` }} />
                        </i>
                        <strong>{row.score}/100</strong>
                      </span>
                    </td>
                    <td>
                      <span
                        className={`performance-rating ${rateClass(row.score)}`}
                      >
                        {rating(row.score)}
                      </span>
                    </td>
                  </tr>
                ))}
                {visible.length === 0 && (
                  <tr>
                    <td colSpan={7} className="empty">
                      No employees match your search.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </section>
          <div className="performance-reference-charts">
            <PerformanceChart
              title="Performance Tier Distribution"
              subtitle="Share of employees across performance tiers"
              data={tierData}
              empty="No employee scores are available for this month."
            />
            <PerformanceChart
              title="Department Performance Rate (Avg / 100)"
              subtitle="Average monthly score comparison across departments"
              data={departmentData}
              empty="No department scores are available for this month."
            />
          </div>
        </>
      )}

      {data && selected && (
        <>
          <section className="performance-employee-hero">
            <span className="performance-avatar large">
              {selected.employee.name
                .split(/\s+/)
                .map((part) => part[0])
                .slice(0, 2)
                .join('')
                .toUpperCase()}
            </span>
            <div>
              <h2>
                {selected.employee.name}{' '}
                <span
                  className={`performance-rating ${rateClass(selected.score)}`}
                >
                  {rating(selected.score)}
                </span>
              </h2>
              <p>
                {selected.employee.designation || 'Employee'} ·{' '}
                {selected.employee.department || 'Unassigned'} · Report for{' '}
                {month}
              </p>
            </div>
            <div className="performance-hero-score">
              <strong>
                {selected.score}
                <small> / 100</small>
              </strong>
              <span>Overall Monthly Performance</span>
            </div>
          </section>
          <section className="performance-employee-kpis">
            <article>
              <strong>{selected.projectsCompleted || 0}</strong>
              <span>Projects Completed</span>
            </article>
            <article>
              <strong>{selected.completed}</strong>
              <span>Tasks Completed</span>
            </article>
            <article>
              <strong>{selected.punctualityRate}%</strong>
              <span>On-Time Delivery</span>
            </article>
            <article>
              <strong>{attendance ? attendanceRate() : '—'}</strong>
              <span>Monthly Attendance</span>
            </article>
          </section>
          <div className="performance-employee-details">
            <section className="card">
              <header>
                <h2>Projects Involved &amp; Completed</h2>
              </header>
              {selected.projects?.length ? (
                <ul>
                  {selected.projects.map((project) => (
                    <li key={project.id}>
                      <span>
                        <strong>{project.name}</strong>
                        <small>{project.client || 'Client not linked'}</small>
                      </span>
                      <span
                        className={`performance-project-status ${project.status === 'completed' ? 'complete' : ''}`}
                      >
                        {project.status.replaceAll('_', ' ')}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">No projects assigned this month.</p>
              )}
            </section>
            <section className="card">
              <header>
                <h2>Monthly Tasks Breakdown</h2>
              </header>
              {selected.tasks?.length ? (
                <ul>
                  {selected.tasks.map((task) => (
                    <li key={task.id}>
                      <span>
                        <strong>{task.title}</strong>
                        <small>
                          {task.dueDate
                            ? `Due ${formatDate(task.dueDate)}`
                            : 'No deadline'}
                        </small>
                      </span>
                      <span className="performance-task-status">
                        {task.status.replaceAll('_', ' ')}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">No tasks logged this month.</p>
              )}
            </section>
          </div>
          <div className="performance-reference-charts">
            <PerformanceChart
              title="Performance Score Breakdown (Out of 100)"
              subtitle={`Weighted score contribution for ${month}`}
              data={scoreBreakdownData}
              empty="No score breakdown is available for this month."
            />
            <PerformanceChart
              title="Monthly Deliverables Rate"
              subtitle="Completed projects vs completed and active tasks"
              data={deliverablesData}
              empty="No project or task deliverables are recorded for this month."
            />
          </div>
        </>
      )}
    </main>
  );
}
