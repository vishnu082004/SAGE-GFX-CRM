import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { FileDown, FileSpreadsheet, FileText } from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip } from 'recharts';

import reportsApi, { blobErrorMessage } from '../services/reportsApi';
import { apiErrorMessage } from '../services/api';
import { TASK_STATUS, PRIORITY, PROJECT_STATUS, CONTENT_STAGE, CLIENT_APPROVAL, ATTENDANCE_STATUS, COMM_TYPE_PILL, optionsOf } from '../constants/labels';
import { currentMonth, formatDate, formatDateTime, formatMinutes, formatTime } from '../utils/format';
import Pill from '../components/Pill';
import Card from '../components/Card';
import Stat from '../components/Stat';
import { SERIES, AXIS, GRID, tooltipStyle } from '../components/charts/chartTheme';

const TYPES = [
  { id: 'employee', label: 'Employee', subject: 'employeeId' },
  { id: 'client', label: 'Client', subject: 'clientId' },
  { id: 'department', label: 'Department', subject: 'departmentId' },
];

const pct = (v) => (v === null || v === undefined ? '—' : `${v}%`);

/** Monthly reports with PDF / Excel / CSV export. All figures come from the API. */
export default function Reports() {
  const [type, setType] = useState('employee');
  const [month, setMonth] = useState(currentMonth());
  const [filters, setFilters] = useState({ employeeId: '', clientId: '', departmentId: '', projectId: '', status: '', employeeDepartment: '' });
  const [options, setOptions] = useState({ employees: [], clients: [], departments: [], projects: [] });
  const [report, setReport] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(null);

  useEffect(() => {
    reportsApi.options().then(setOptions).catch((e) => setError(apiErrorMessage(e, 'Could not load report options')));
  }, []);

  const subjectKey = TYPES.find((t) => t.id === type).subject;
  const subjectId = filters[subjectKey];

  const params = useMemo(() => {
    const p = { month, [subjectKey]: subjectId };
    if (filters.status) p.status = filters.status;
    if (filters.projectId) p.projectId = filters.projectId;
    if (type !== 'client' && filters.clientId) p.clientId = filters.clientId;
    return p;
  }, [month, subjectKey, subjectId, filters, type]);

  useEffect(() => {
    if (!subjectId || !month) { setReport(null); return undefined; }
    let cancelled = false;
    setLoading(true);
    setError(null);
    reportsApi.get(type, params)
      .then((r) => !cancelled && setReport(r))
      .catch((e) => { if (!cancelled) { setReport(null); setError(apiErrorMessage(e, 'Could not build the report')); } })
      .finally(() => !cancelled && setLoading(false));
    return () => { cancelled = true; };
  }, [type, params, subjectId, month]);

  async function exportAs(format) {
    if (format === 'pdf') {
      window.print();
      return;
    }
    setExporting(format);
    setError(null);
    try {
      await reportsApi.download(type, format, params);
    } catch (e) {
      setError(await blobErrorMessage(e, 'Export failed'));
    } finally {
      setExporting(null);
    }
  }

  const set = (patch) => setFilters((f) => ({ ...f, ...patch }));
  const employees = filters.employeeDepartment
    ? options.employees.filter((e) => String(e.departmentId) === filters.employeeDepartment)
    : options.employees;
  const projectChoices = type === 'client' && filters.clientId
    ? options.projects.filter((p) => String(p.clientId) === filters.clientId)
    : filters.clientId ? options.projects.filter((p) => String(p.clientId) === filters.clientId) : options.projects;

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Employee performance</h1>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 14 }}>Review employee tasks, attendance, workload, and monthly progress. Print or export reports as needed.</p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn" disabled={!report || !!exporting} onClick={() => exportAs('pdf')}>
            <FileText size={14} /> Save as PDF
          </button>
          <button type="button" className="btn" disabled={!report || !!exporting} onClick={() => exportAs('xlsx')}>
            <FileSpreadsheet size={14} /> {exporting === 'xlsx' ? 'Preparing…' : 'Excel'}
          </button>
          <button type="button" className="btn" disabled={!report || !!exporting} onClick={() => exportAs('csv')}>
            <FileDown size={14} /> {exporting === 'csv' ? 'Preparing…' : 'CSV'}
          </button>
        </div>
      </div>

      <div className="tabs" role="tablist">
        {TYPES.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={type === t.id} className={`tab${type === t.id ? ' active' : ''}`}
            onClick={() => { setType(t.id); setReport(null); set({ projectId: '', status: '' }); }}>
            {t.label} report
          </button>
        ))}
      </div>

      <div className="toolbar" style={{ alignItems: 'center' }}>
        <input type="month" className="input" style={{ width: 'auto', minWidth: 0 }} value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} aria-label="Month and year" />

        {type === 'employee' && (
          <>
            <select className="select" value={filters.employeeDepartment} onChange={(e) => set({ employeeDepartment: e.target.value, employeeId: '' })} aria-label="Department">
              <option value="">All departments</option>
              {options.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
            <select className="select" value={filters.employeeId} onChange={(e) => set({ employeeId: e.target.value })} aria-label="Employee">
              <option value="">Choose an employee…</option>
              {employees.map((e) => <option key={e.id} value={e.id}>{e.name}{e.employeeCode ? ` (${e.employeeCode})` : ''}{e.status !== 'active' ? ' — inactive' : ''}</option>)}
            </select>
          </>
        )}
        {type === 'department' && (
          <select className="select" value={filters.departmentId} onChange={(e) => set({ departmentId: e.target.value })} aria-label="Department">
            <option value="">Choose a department…</option>
            {options.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        )}
        <select className="select" value={filters.clientId} onChange={(e) => set({ clientId: e.target.value, projectId: '' })} aria-label="Client">
          <option value="">{type === 'client' ? 'Choose a client…' : 'All clients'}</option>
          {options.clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select className="select" value={filters.projectId} onChange={(e) => set({ projectId: e.target.value })} aria-label="Project">
          <option value="">All projects</option>
          {projectChoices.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <select className="select" value={filters.status} onChange={(e) => set({ status: e.target.value })} aria-label="Task status">
          <option value="">All task statuses</option>
          {optionsOf(TASK_STATUS).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        {loading && <span className="muted" style={{ fontSize: 13 }}>Building report…</span>}
      </div>

      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {!subjectId && <div className="card empty">Choose {type === 'employee' ? 'an employee' : `a ${type}`} to build the report.</div>}

      {report && report.type === type && (
        <>
          <ReportHeader report={report} />
          {type === 'employee' && <EmployeeReport r={report} />}
          {type === 'client' && <ClientReport r={report} />}
          {type === 'department' && <DepartmentReport r={report} />}
          <p className="muted" style={{ fontSize: 12, marginTop: 12 }}>
            Tasks belong to the month their due date falls in (or, without a due date, the month they were created).
            Statuses are as of now.
          </p>
        </>
      )}
    </div>
  );
}

function ReportHeader({ report }) {
  const s = report.subject;
  const name = s.employeeCode || s.clientCode ? `${s.name} (${s.employeeCode || s.clientCode})` : s.name;
  return (
    <div className="report-head">
      <div>
        <div className="muted" style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.05em' }}>{report.type} report · {report.period.label}</div>
        <h2 style={{ margin: '2px 0 0' }}>{name}</h2>
      </div>
    </div>
  );
}

function TaskStats({ t }) {
  return (
    <div className="stats">
      <Stat value={t.total} label="Total tasks" />
      <Stat value={t.completed} label="Completed" />
      <Stat value={t.pending} label="Pending" />
      <Stat value={t.inProgress} label="In progress" />
      <Stat value={t.overdue} label="Overdue" warn={t.overdue > 0} />
      <Stat value={pct(t.completionRate)} label="Completion rate" />
    </div>
  );
}

function StatusChart({ t }) {
  const data = [
    { name: 'Completed', value: t.completed, fill: SERIES.completed },
    { name: 'In progress', value: t.inProgress, fill: SERIES.inProgress },
    { name: 'Pending', value: t.pending, fill: SERIES.pending },
    { name: 'Overdue', value: t.overdue, fill: SERIES.overdue },
  ];
  if (!t.total) return null;
  return (
    <Card title="Task status">
      <div style={{ width: '100%', height: 200 }}>
        <ResponsiveContainer>
          <BarChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
            <CartesianGrid stroke={GRID} vertical={false} />
            <XAxis dataKey="name" tick={AXIS} stroke={GRID} />
            <YAxis allowDecimals={false} tick={AXIS} stroke={GRID} />
            <Tooltip {...tooltipStyle} />
            <Bar dataKey="value" name="Tasks" radius={[4, 4, 0, 0]} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <p className="muted" style={{ fontSize: 12, margin: '6px 0 0' }}>Overdue tasks are also counted in pending or in progress.</p>
    </Card>
  );
}

/** Generic detail table; `cols` = [label, render(row)]. */
function Section({ title, rows, cols, empty = 'No records for this month.' }) {
  return (
    <Card title={`${title} (${rows.length})`} className="mt-16">
      {rows.length === 0 ? (
        <p className="muted" style={{ margin: 0 }}>{empty}</p>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr>{cols.map(([label]) => <th key={label}>{label}</th>)}</tr></thead>
            <tbody>
              {rows.slice(0, 500).map((row, i) => (
                <tr key={row.id ?? i}>{cols.map(([label, render]) => <td key={label}>{render(row)}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {rows.length > 500 && <p className="muted" style={{ fontSize: 12, margin: '8px 0 0' }}>Showing the first 500 of {rows.length}. Export for the full list.</p>}
    </Card>
  );
}

const taskCols = (withAssignee) => [
  ['Task', (t) => <><Link to={`/tasks/${t.id}`} className="link">{t.title}</Link><div className="muted" style={{ fontSize: 12 }}>{t.taskCode}</div></>],
  ['Client / project', (t) => <span style={{ fontSize: 13 }}>{t.client?.name || '—'}{t.project ? <div className="muted">{t.project.name}</div> : null}</span>],
  ...(withAssignee ? [['Assignee', (t) => t.assignee?.name || <span className="muted">Unassigned</span>]] : []),
  ['Status', (t) => <Pill map={TASK_STATUS} value={t.status} />],
  ['Priority', (t) => <Pill map={PRIORITY} value={t.priority} />],
  ['Due', (t) => <span className={t.overdue ? 'overdue-text' : 'muted'}>{formatDate(t.dueDate)}</span>],
  ['Completed', (t) => <span className="muted" style={{ fontSize: 13 }}>{t.completedAt ? formatDateTime(t.completedAt) : '—'}</span>],
];

function EmployeeReport({ r }) {
  const a = r.summary.attendance;
  return (
    <>
      <TaskStats t={r.summary.tasks} />
      <div className="stats">
        <Stat value={a.workingDays} label="Working days" />
        <Stat value={formatMinutes(a.workingMinutes)} label="Working duration" />
        <Stat value={formatMinutes(a.averageMinutesPerDay)} label="Average per day" />
        <Stat value={r.summary.clients} label="Clients" />
        <Stat value={r.summary.projects} label="Projects" />
        <Stat value={r.summary.content} label="Content" />
        <Stat value={r.summary.revisions} label="Revisions" />
      </div>
      <StatusChart t={r.summary.tasks} />
      <Section title="Tasks" rows={r.tasks} cols={taskCols(false)} />
      <Section title="Login / logout" rows={r.attendance} cols={[
        ['Date', (d) => formatDate(d.date)], ['Status', (d) => <Pill map={ATTENDANCE_STATUS} value={d.status} />],
        ['First login', (d) => formatTime(d.firstLoginAt)], ['Last logout', (d) => formatTime(d.lastLogoutAt)],
        ['Worked', (d) => formatMinutes(d.workedMinutes)], ['Sessions', (d) => d.sessions],
      ]} />
      <Section title="Clients worked on" rows={r.clients} cols={[['Client', (c) => <Link to={`/clients/${c.id}`} className="link">{c.name}</Link>], ['Tasks', (c) => c.tasks], ['Content', (c) => c.content]]} />
      <Section title="Projects" rows={r.projects} cols={[
        ['Project', (p) => <Link to={`/projects/${p.id}`} className="link">{p.name}</Link>], ['Client', (p) => p.client || '—'],
        ['Status', (p) => (p.status ? <Pill map={PROJECT_STATUS} value={p.status} /> : '—')], ['Tasks in month', (p) => p.tasksInMonth], ['Member', (p) => (p.member ? 'Yes' : '')],
      ]} />
      <Section title="Content" rows={r.content} cols={[
        ['Date', (c) => formatDate(c.contentDate)], ['Topic', (c) => c.topic], ['Client', (c) => c.client || '—'],
        ['Stage', (c) => <Pill map={CONTENT_STAGE} value={c.status} />], ['Role', (c) => c.role], ['Revisions', (c) => c.revisionCount],
      ]} />
      <Section title="Revisions" rows={r.revisions} cols={[
        ['#', (x) => x.revisionNumber], ['Content', (x) => x.content || '—'], ['Feedback', (x) => x.feedback], ['Status', (x) => x.status], ['Requested', (x) => formatDateTime(x.createdAt)],
      ]} />
    </>
  );
}

function ClientReport({ r }) {
  const s = r.summary;
  return (
    <>
      <div className="stats">
        <Stat value={s.projects.total} label="Projects" />
        <Stat value={s.content.total} label="Content" />
        <Stat value={s.content.approved} label="Approved content" />
        <Stat value={s.content.published} label="Published" />
        <Stat value={s.revisions} label="Revisions" />
        <Stat value={s.team} label="Team involved" />
        <Stat value={s.communications.total} label="Communications" />
      </div>
      <TaskStats t={s.tasks} />
      <StatusChart t={s.tasks} />
      <Section title="Projects" rows={r.projects} cols={[
        ['Project', (p) => <Link to={`/projects/${p.id}`} className="link">{p.name}</Link>], ['Status', (p) => <Pill map={PROJECT_STATUS} value={p.status} />],
        ['Department', (p) => p.department || '—'], ['End', (p) => formatDate(p.endDate)], ['Tasks in month', (p) => p.tasksInMonth],
      ]} />
      <Section title="Tasks" rows={r.tasks} cols={taskCols(true)} />
      <Section title="Content" rows={r.content} cols={[
        ['Date', (c) => formatDate(c.contentDate)], ['Topic', (c) => c.topic], ['Stage', (c) => <Pill map={CONTENT_STAGE} value={c.status} />],
        ['Client approval', (c) => <Pill map={CLIENT_APPROVAL} value={c.approvalStatus} />], ['Published', (c) => formatDate(c.publishedDate)], ['Revisions', (c) => c.revisionCount],
      ]} />
      <Section title="Revisions" rows={r.revisions} cols={[['#', (x) => x.revisionNumber], ['Content', (x) => x.content || '—'], ['Feedback', (x) => x.feedback], ['Status', (x) => x.status], ['Assigned to', (x) => x.assignedTo || '—']]} />
      <Section title="Team involved" rows={r.team} cols={[['Employee', (t) => t.name], ['Involvement', (t) => t.roles], ['Tasks', (t) => t.tasks], ['Content', (t) => t.content]]} />
      <Section title="Communication" rows={r.communications} cols={[
        ['Date', (c) => `${formatDate(c.commDate)}${c.commTime ? ` ${c.commTime}` : ''}`], ['Type', (c) => <Pill map={COMM_TYPE_PILL} value={c.commType} />],
        ['Message', (c) => c.message || '—'], ['Added by', (c) => c.addedBy || '—'], ['Follow-up', (c) => formatDate(c.followUpDate)],
      ]} />
    </>
  );
}

function DepartmentReport({ r }) {
  const workloadCols = (first) => [
    first, ['Total', (x) => x.total], ['Completed', (x) => x.completed], ['Pending', (x) => x.pending],
    ['In progress', (x) => x.inProgress], ['Overdue', (x) => <span className={x.overdue ? 'overdue-text' : ''}>{x.overdue}</span>], ['Completion', (x) => pct(x.completionRate)],
  ];
  const chartData = r.employeeWorkload.filter((e) => e.total > 0).slice(0, 15).map((e) => ({ name: e.name, completed: e.completed, open: e.total - e.completed - e.cancelled }));
  return (
    <>
      <TaskStats t={r.summary.tasks} />
      <div className="stats">
        <Stat value={r.summary.employees} label="Active employees" />
        <Stat value={r.summary.clients} label="Clients served" />
        <Stat value={r.summary.unassignedTasks} label="Unassigned tasks" warn={r.summary.unassignedTasks > 0} />
      </div>
      {chartData.length > 0 && (
        <Card title="Employee workload">
          <div style={{ width: '100%', height: Math.max(180, chartData.length * 30 + 40) }}>
            <ResponsiveContainer>
              <BarChart data={chartData} layout="vertical" margin={{ top: 4, right: 12, left: 8, bottom: 0 }}>
                <CartesianGrid stroke={GRID} horizontal={false} />
                <XAxis type="number" allowDecimals={false} tick={AXIS} stroke={GRID} />
                <YAxis type="category" dataKey="name" width={130} tick={AXIS} stroke={GRID} />
                <Tooltip {...tooltipStyle} />
                <Bar dataKey="completed" stackId="w" name="Completed" fill={SERIES.completed} />
                <Bar dataKey="open" stackId="w" name="Not completed" fill={SERIES.open} radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      )}
      <Section title="Employee workload" rows={r.employeeWorkload} cols={workloadCols(['Employee', (e) => <>{e.name}{!e.inDepartment && <span className="muted" style={{ fontSize: 12 }}> · other department</span>}</>])} />
      <Section title="Client workload" rows={r.clientWorkload} cols={workloadCols(['Client', (c) => c.name])} />
      <Section title="Tasks" rows={r.tasks} cols={taskCols(true)} />
    </>
  );
}
