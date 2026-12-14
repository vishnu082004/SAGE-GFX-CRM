import React, { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import attendanceApi from '../services/attendanceApi';
import departmentsApi from '../services/departmentsApi';
import usersApi from '../services/usersApi';
import { apiErrorMessage } from '../services/api';
import {
  ATTENDANCE_STATUS,
  SESSION_STATUS,
  optionsOf,
} from '../constants/labels';
import {
  currentMonth,
  formatDate,
  formatDateTime,
  formatMinutes,
  formatMonth,
  formatTime,
  todayKey,
} from '../utils/format';
import Pill from '../components/Pill';
import Pagination from '../components/Pagination';
import CorrectSessionDialog from '../components/CorrectSessionDialog';
import { Loading } from '../components/States';

const TABS = [
  { id: 'daily', label: 'Daily' },
  { id: 'monthly', label: 'Monthly' },
  { id: 'sessions', label: 'Login / logout history' },
];

/** Admin attendance: daily, monthly, and the raw session log. */
export default function Attendance() {
  const [params, setParams] = useSearchParams();
  const tab = TABS.some((t) => t.id === params.get('tab'))
    ? params.get('tab')
    : 'daily';
  const [departments, setDepartments] = useState([]);

  useEffect(() => {
    departmentsApi
      .list()
      .then(setDepartments)
      .catch(() => {});
  }, []);

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Attendance Overview</h1>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 14 }}>
            Daily check-ins, working status, and exception monitoring
          </p>
        </div>
      </div>

      <div className="tabs" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={`tab${tab === t.id ? ' active' : ''}`}
            onClick={() => setParams({ tab: t.id })}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'daily' && <DailyView departments={departments} />}
      {tab === 'monthly' && <MonthlyView departments={departments} />}
      {tab === 'sessions' && <SessionsView />}
    </div>
  );
}

function DepartmentSelect({ departments, value, onChange }) {
  return (
    <select
      className="select"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-label="Filter by department"
    >
      <option value="">All departments</option>
      {departments.map((d) => (
        <option key={d.id} value={d.id}>
          {d.name}
        </option>
      ))}
    </select>
  );
}

// ---------------------------------------------------------------------------

function DailyView({ departments }) {
  const [date, setDate] = useState(todayKey());
  const [departmentId, setDepartmentId] = useState('');
  const [status, setStatus] = useState('');
  const [data, setData] = useState(null);
  const [monthlyRows, setMonthlyRows] = useState([]);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = { ...(departmentId ? { departmentId } : {}) };
      const [dailyData, monthlyData] = await Promise.all([
        attendanceApi.daily({ date, ...params }),
        attendanceApi.monthly({ month: date.slice(0, 7), ...params }),
      ]);
      setData(dailyData);
      setMonthlyRows(monthlyData.rows || []);
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not load daily attendance'));
    } finally {
      setLoading(false);
    }
  }, [date, departmentId]);

  useEffect(() => {
    load();
  }, [load]);

  const rows = (data?.rows || []).filter((r) =>
    !status
      ? true
      : status === 'absent'
        ? ['absent', 'not_logged_in'].includes(r.status)
        : r.status === status
  );

  return (
    <div>
      <div className="toolbar" style={{ alignItems: 'center' }}>
        <input
          type="date"
          className="input"
          style={{ width: 'auto', minWidth: 0 }}
          value={date}
          max={todayKey()}
          onChange={(e) => e.target.value && setDate(e.target.value)}
          aria-label="Date"
        />
        <DepartmentSelect
          departments={departments}
          value={departmentId}
          onChange={setDepartmentId}
        />
        <select
          className="select"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          aria-label="Filter by status"
        >
          <option value="">All statuses</option>
          <option value="present">Present</option>
          <option value="active">Logged in now</option>
          <option value="missed_logout">Missed logout</option>
          <option value="absent">Absent / not logged in</option>
          <option value="off">Weekly off</option>
        </select>
        {loading && <Loading />}
      </div>

      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}

      {data && (
        <>
          <div className="table-wrap attendance-reference-table-wrap">
            <table className="table attendance-reference-table">
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Department</th>
                  <th>Check-in</th>
                  <th>Monthly Rate</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={6} className="empty">
                      No employees match.
                    </td>
                  </tr>
                )}
                {rows.map((r) => {
                  const month = monthlyRows.find(
                    (row) => row.user.id === r.user.id
                  );
                  const assessed =
                    (month?.presentDays || 0) + (month?.absentDays || 0);
                  const rate = assessed
                    ? `${Math.round((month.presentDays / assessed) * 100)}%`
                    : '?';
                  const label =
                    {
                      active: 'Working',
                      present: 'Present',
                      missed_logout: 'Late',
                      absent: 'Absent',
                      not_logged_in: 'Absent',
                      off: 'Off',
                      not_joined: 'Not joined',
                      upcoming: 'Upcoming',
                    }[r.status] || r.status;
                  const initials = r.user.name
                    .split(/\s+/)
                    .map((part) => part[0])
                    .slice(0, 2)
                    .join('')
                    .toUpperCase();
                  return (
                    <tr
                      key={r.user.id}
                      className={
                        r.status === 'missed_logout' ? 'row-warning' : ''
                      }
                    >
                      <td>
                        <Link
                          to={`/attendance/employees/${r.user.id}`}
                          className="attendance-employee-link"
                        >
                          <span className="attendance-avatar">{initials}</span>
                          <strong>{r.user.name}</strong>
                        </Link>
                      </td>
                      <td>{r.user.department?.name || '?'}</td>
                      <td>{formatTime(r.firstLoginAt)}</td>
                      <td>{rate}</td>
                      <td>
                        <span
                          className={`attendance-status attendance-status-${r.status}`}
                        >
                          {label}
                        </span>
                      </td>
                      <td>
                        <Link
                          to={`/attendance/employees/${r.user.id}`}
                          className="attendance-inspect-link"
                        >
                          Inspect
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

function MonthlyView({ departments }) {
  const [month, setMonth] = useState(currentMonth());
  const [departmentId, setDepartmentId] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    attendanceApi
      .monthly({ month, ...(departmentId ? { departmentId } : {}) })
      .then((d) => !cancelled && setData(d))
      .catch(
        (err) =>
          !cancelled &&
          setError(apiErrorMessage(err, 'Could not load monthly attendance'))
      )
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [month, departmentId]);

  const rows = data?.rows || [];

  return (
    <div>
      <div className="toolbar" style={{ alignItems: 'center' }}>
        <input
          type="month"
          className="input"
          style={{ width: 'auto', minWidth: 0 }}
          value={month}
          max={currentMonth()}
          onChange={(e) => e.target.value && setMonth(e.target.value)}
          aria-label="Month"
        />
        <DepartmentSelect
          departments={departments}
          value={departmentId}
          onChange={setDepartmentId}
        />
        {loading && <Loading />}
      </div>

      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}

      {data && (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Employee</th>
                <th>Present</th>
                <th>Absent</th>
                <th>Weekly off</th>
                <th>Missed logouts</th>
                <th>Total worked</th>
                <th>Avg / day</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr>
                  <td colSpan={7} className="empty">
                    No employees for {formatMonth(month)}.
                  </td>
                </tr>
              )}
              {rows.map((r) => (
                <tr key={r.user.id}>
                  <td>
                    <Link
                      to={`/attendance/employees/${r.user.id}`}
                      className="link"
                    >
                      {r.user.name}
                    </Link>
                    <div className="muted" style={{ fontSize: 12 }}>
                      {[r.user.employeeCode, r.user.department?.name]
                        .filter(Boolean)
                        .join(' · ')}
                      {r.user.status !== 'active' && ' · Inactive'}
                    </div>
                  </td>
                  <td>{r.presentDays}</td>
                  <td className={r.absentDays > 0 ? 'overdue-text' : ''}>
                    {r.absentDays}
                  </td>
                  <td className="muted">{r.offDays}</td>
                  <td>
                    {r.missedLogouts > 0 ? (
                      <span className="pill pill-amber">{r.missedLogouts}</span>
                    ) : (
                      0
                    )}
                  </td>
                  <td>{formatMinutes(r.totalMinutes)}</td>
                  <td>
                    {r.presentDays
                      ? formatMinutes(r.averageMinutesPerDay)
                      : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="muted" style={{ fontSize: 12, marginTop: 8 }}>
        Absent counts working days with no login, from the employee’s joining
        date up to today. Weekly off days are not counted.
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------

function SessionsView() {
  const [filters, setFilters] = useState({
    userId: '',
    status: '',
    from: '',
    to: '',
    page: 1,
  });
  const [users, setUsers] = useState([]);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [correcting, setCorrecting] = useState(null);

  useEffect(() => {
    usersApi
      .options()
      .then(setUsers)
      .catch(() => {});
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = Object.fromEntries(
        Object.entries(filters).filter(([, v]) => v !== '')
      );
      setData(await attendanceApi.sessions({ ...params, limit: 25 }));
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not load login history'));
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    load();
  }, [load]);

  const set = (patch) =>
    setFilters((prev) => ({ ...prev, ...patch, page: patch.page ?? 1 }));
  const sessions = data?.sessions || [];

  return (
    <div>
      <div className="toolbar" style={{ alignItems: 'center' }}>
        <select
          className="select"
          value={filters.userId}
          onChange={(e) => set({ userId: e.target.value })}
          aria-label="Filter by employee"
        >
          <option value="">All employees</option>
          {users.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
        </select>
        <select
          className="select"
          value={filters.status}
          onChange={(e) => set({ status: e.target.value })}
          aria-label="Filter by session status"
        >
          <option value="">All sessions</option>
          {optionsOf(SESSION_STATUS).map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <label
          className="muted"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            fontSize: 13,
          }}
        >
          From
          <input
            type="date"
            className="input"
            style={{ width: 'auto', minWidth: 0 }}
            value={filters.from}
            onChange={(e) => set({ from: e.target.value })}
          />
        </label>
        <label
          className="muted"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            fontSize: 13,
          }}
        >
          to
          <input
            type="date"
            className="input"
            style={{ width: 'auto', minWidth: 0 }}
            value={filters.to}
            onChange={(e) => set({ to: e.target.value })}
          />
        </label>
        {loading && <Loading />}
      </div>

      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}

      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Employee</th>
              <th>Date</th>
              <th>Login</th>
              <th>Logout</th>
              <th>Duration</th>
              <th>Session</th>
              <th aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {data && sessions.length === 0 && (
              <tr>
                <td colSpan={7} className="empty">
                  No sessions match.
                </td>
              </tr>
            )}
            {sessions.map((s) => (
              <tr
                key={s.id}
                className={
                  s.sessionStatus === 'auto_closed' ? 'row-warning' : ''
                }
              >
                <td>
                  <Link
                    to={`/attendance/employees/${s.user.id}`}
                    className="link"
                  >
                    {s.user.name}
                  </Link>
                </td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  {formatDate(s.workDate)}
                </td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  {formatDateTime(s.loginAt)}
                </td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  {s.logoutAt ? (
                    formatDateTime(s.logoutAt)
                  ) : (
                    <span className="muted">—</span>
                  )}
                </td>
                <td>
                  {s.durationMinutes !== null
                    ? formatMinutes(s.durationMinutes)
                    : '—'}
                </td>
                <td>
                  <Pill map={SESSION_STATUS} value={s.sessionStatus} />
                  {s.notes && (
                    <div
                      className="muted"
                      style={{ fontSize: 11, maxWidth: 260, marginTop: 4 }}
                    >
                      {s.notes}
                    </div>
                  )}
                </td>
                <td style={{ textAlign: 'right' }}>
                  {s.sessionStatus !== 'open' && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => setCorrecting(s)}
                    >
                      Correct
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Pagination
        pagination={data?.pagination}
        onChange={(page) => set({ page })}
      />

      {correcting && (
        <CorrectSessionDialog
          session={correcting}
          employeeName={correcting.user.name}
          onClose={() => setCorrecting(null)}
          onSaved={() => {
            setCorrecting(null);
            load();
          }}
        />
      )}
    </div>
  );
}
