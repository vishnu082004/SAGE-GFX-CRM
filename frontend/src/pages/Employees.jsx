import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useSearchParams } from 'react-router-dom';
import {
  Plus,
  Pencil,
  Search,
  UserCheck,
  UserX,
  MoreHorizontal,
  RefreshCw,
} from 'lucide-react';

import usersApi from '../services/usersApi';
import departmentsApi from '../services/departmentsApi';
import attendanceApi from '../services/attendanceApi';
import { apiErrorMessage } from '../services/api';
import useAuth from '../hooks/useAuth';
import StatusBadge from '../components/StatusBadge';
import Pagination from '../components/Pagination';
import ConfirmDialog from '../components/ConfirmDialog';
import EmployeeForm from '../components/EmployeeForm';
import { useNotice } from '../context/ToastContext';
import { Loading } from '../components/States';
import Modal from '../components/Modal';
import { todayKey } from '../utils/format';

const PAGE_SIZE = 10;
const employeeTodayLabel = (value) =>
  ({
    active: 'Working',
    present: 'Working',
    missed_logout: 'Late',
    absent: 'Absent',
    not_logged_in: 'Absent',
    off: 'Off',
  })[value] || '—';

export default function Employees() {
  const { user: currentUser } = useAuth();
  const isAdmin = currentUser?.role?.name === 'admin';
  const [searchParams] = useSearchParams();
  const requestId = useRef(0);

  const [data, setData] = useState({ users: [], pagination: null });
  const [registrationRequests, setRegistrationRequests] = useState([]);
  const [requestsLoading, setRequestsLoading] = useState(false);
  const [requestsError, setRequestsError] = useState('');
  const [departments, setDepartments] = useState([]);
  const [roles, setRoles] = useState([]);

  const [filters, setFilters] = useState({
    search: searchParams.get('search') || '',
    departmentId: '',
    roleId: '',
    status: '',
    sortBy: 'name',
    sortDir: 'asc',
    page: 1,
  });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  // Success messages show as toasts.
  const setNotice = useNotice();
  const [editing, setEditing] = useState(null); // null = closed, {} = create
  const [confirming, setConfirming] = useState(null);
  const [resetLink, setResetLink] = useState('');
  const [todayAttendance, setTodayAttendance] = useState({});

  const loadRegistrationRequests = useCallback(async () => {
    if (!isAdmin) return;
    setRequestsLoading(true);
    setRequestsError('');
    try {
      const result = await usersApi.registrationRequests();
      setRegistrationRequests(result.requests || []);
    } catch (err) {
      setRequestsError(
        apiErrorMessage(err, 'Could not load employee registration requests')
      );
    } finally {
      setRequestsLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    loadRegistrationRequests();
  }, [loadRegistrationRequests]);

  useEffect(() => {
    if (!isAdmin) return undefined;
    let active = true;
    attendanceApi
      .daily({ date: todayKey() })
      .then((result) => {
        if (active)
          setTodayAttendance(
            Object.fromEntries(
              (result.rows || []).map((row) => [row.user.id, row.status])
            )
          );
      })
      .catch(() => {
        if (active) setTodayAttendance({});
      });
    return () => {
      active = false;
    };
  }, [isAdmin]);

  // Dropdown options are fetched once — they do not change as filters change.
  useEffect(() => {
    Promise.all([
      isAdmin ? departmentsApi.list() : Promise.resolve([]),
      isAdmin ? usersApi.roles() : Promise.resolve([]),
    ])
      .then(([depts, roleList]) => {
        setDepartments(depts);
        setRoles(roleList);
      })
      .catch((err) =>
        setError(apiErrorMessage(err, 'Could not load form options'))
      );
  }, [isAdmin]);

  const load = useCallback(async (active) => {
    // Drop out-of-order responses so a slow earlier search cannot overwrite a later one.
    const id = ++requestId.current;
    setLoading(true);
    setError(null);
    try {
      // Empty filter values are dropped so the API is not sent `status=`.
      const params = { limit: PAGE_SIZE };
      Object.entries(active).forEach(([key, value]) => {
        if (value !== '' && value !== null && value !== undefined)
          params[key] = value;
      });
      const result = await usersApi.list(params);
      if (id === requestId.current) setData(result);
    } catch (err) {
      if (id !== requestId.current) return;
      setError(apiErrorMessage(err, 'Could not load employees'));
      setData({ users: [], pagination: null });
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => load(filters), 300);
    return () => clearTimeout(timer);
  }, [filters, load]);

  /** Any filter change resets to page 1 — page 4 of the old result set is meaningless. */
  function setFilter(patch) {
    setNotice(null);
    setFilters((prev) => ({ ...prev, ...patch, page: patch.page ?? 1 }));
  }

  function handleSaved(message) {
    setEditing(null);
    setNotice(message);
    load(filters);
  }

  async function changeStatus(employee, status) {
    try {
      await usersApi.setStatus(employee.id, status);
      setNotice(
        `${employee.name} ${status === 'active' ? 'activated' : 'deactivated'}.`
      );
      load(filters);
    } catch (err) {
      // Rethrown so the dialog stays open and shows why it failed (for example
      // "this is the last active admin").
      throw new Error(apiErrorMessage(err, 'Could not change the status'));
    }
  }

  async function issueReset(employee) {
    try {
      const result = await usersApi.issuePasswordReset(employee.id);
      setResetLink(
        `${window.location.origin}/credential-setup?purpose=password_reset&token=${encodeURIComponent(result.resetToken)}`
      );
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not create a password reset link'));
    }
  }

  async function reviewRegistration(employee, decision) {
    if (
      decision === 'reject' &&
      !window.confirm(`Reject the registration request from ${employee.name}?`)
    )
      return;
    try {
      await usersApi.decideRegistration(employee.id, decision);
      setNotice(
        decision === 'approve'
          ? `${employee.name} can now sign in.`
          : `${employee.name}'s request was rejected.`
      );
      await loadRegistrationRequests();
      await load(filters);
    } catch (err) {
      setError(
        apiErrorMessage(err, 'Could not review the registration request')
      );
    }
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Employees</h1>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 14 }}>
            Team directory, department assignments, and active workload
          </p>
        </div>
        {isAdmin && (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setEditing({})}
          >
            <Plus size={15} />
            Add Employee
          </button>
        )}
      </div>
      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}

      {isAdmin && (
        <section
          className="card registration-requests"
          aria-labelledby="registration-requests-heading"
        >
          <div className="registration-requests-head">
            <div>
              <h2 id="registration-requests-heading">
                Employee registration requests
              </h2>
              <p className="muted">
                Approve an employee before they can sign in.
              </p>
            </div>
            <div className="registration-requests-actions">
              <span className="badge">
                {registrationRequests.length} pending
              </span>
              <button
                type="button"
                className="btn btn-sm"
                onClick={loadRegistrationRequests}
                disabled={requestsLoading}
              >
                <RefreshCw
                  size={13}
                  className={requestsLoading ? 'smm-spinning' : ''}
                />{' '}
                Refresh
              </button>
            </div>
          </div>
          {requestsError ? (
            <div className="alert alert-error" role="alert">
              {requestsError}
            </div>
          ) : requestsLoading ? (
            <Loading block />
          ) : registrationRequests.length === 0 ? (
            <p className="empty">
              No employee registrations are waiting for approval.
            </p>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Username</th>
                    <th>Department</th>
                    <th>Requested</th>
                    <th>Review</th>
                  </tr>
                </thead>
                <tbody>
                  {registrationRequests.map((request) => (
                    <tr key={request.id}>
                      <td>{request.name}</td>
                      <td>{request.email}</td>
                      <td>{request.username}</td>
                      <td>{request.department?.name || '—'}</td>
                      <td>
                        {request.createdAt
                          ? new Date(request.createdAt).toLocaleDateString()
                          : '—'}
                      </td>
                      <td className="registration-review-actions">
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          onClick={() => reviewRegistration(request, 'approve')}
                        >
                          <UserCheck size={13} /> Approve
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-danger"
                          onClick={() => reviewRegistration(request, 'reject')}
                        >
                          <UserX size={13} /> Reject
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      <div className="toolbar employee-reference-toolbar">
        <div style={{ position: 'relative' }}>
          <Search
            size={15}
            style={{
              position: 'absolute',
              left: 10,
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--color-text-muted)',
            }}
          />
          <input
            className="input"
            style={{ paddingLeft: 32, minWidth: 250 }}
            placeholder="Search team members..."
            value={filters.search}
            onChange={(e) => setFilter({ search: e.target.value })}
            aria-label="Search employees"
          />
        </div>

        <details className="employee-directory-filters">
          <summary>Filters</summary>
          <div className="employee-directory-filter-menu">
            <select
              className="select"
              value={filters.departmentId}
              onChange={(e) => setFilter({ departmentId: e.target.value })}
              aria-label="Filter by department"
            >
              <option value="">All departments</option>
              <option value="none">— Unassigned —</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>

            <select
              className="select"
              value={filters.roleId}
              onChange={(e) => setFilter({ roleId: e.target.value })}
              aria-label="Filter by role"
            >
              <option value="">All roles</option>
              {roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>

            <select
              className="select"
              value={filters.status}
              onChange={(e) => setFilter({ status: e.target.value })}
              aria-label="Filter by status"
            >
              <option value="">All statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>

            {(filters.search ||
              filters.departmentId ||
              filters.roleId ||
              filters.status) && (
              <button
                type="button"
                className="btn"
                onClick={() =>
                  setFilter({
                    search: '',
                    departmentId: '',
                    roleId: '',
                    status: '',
                  })
                }
              >
                Clear filters
              </button>
            )}
          </div>
        </details>
      </div>

      {loading ? (
        <Loading block />
      ) : data.users.length === 0 ? (
        <p className="empty">No employees match these filters.</p>
      ) : (
        <div className="employee-card-grid">
          {data.users.map((emp) => {
            const isSelf = emp.id === currentUser?.id;
            const initials = emp.name
              .split(/\s+/)
              .filter(Boolean)
              .slice(0, 2)
              .map((part) => part[0])
              .join('')
              .toUpperCase();
            return (
              <article
                className="card employee-directory-card employee-reference-card"
                key={emp.id}
              >
                <div className="employee-directory-heading">
                  {emp.profileImage ? (
                    <img
                      className="employee-directory-avatar"
                      src={emp.profileImage}
                      alt=""
                    />
                  ) : (
                    <span
                      className="employee-directory-avatar employee-directory-initials"
                      aria-hidden="true"
                    >
                      {initials}
                    </span>
                  )}
                  <div className="employee-reference-identity">
                    <h2>
                      {emp.name}
                      {isSelf ? ' (you)' : ''}
                    </h2>
                    <p className="muted">
                      {emp.designation || emp.role?.name || 'Employee'}
                    </p>
                    <small>{emp.email}</small>
                  </div>
                  <StatusBadge status={emp.status} />
                </div>
                <div className="employee-reference-stats">
                  <div>
                    <strong>
                      {emp.department?.name
                        ?.replace('Web Development', 'Web Dev')
                        .replace(/Videography|Video Editing/, 'Video') || '—'}
                    </strong>
                    <small>Dept</small>
                  </div>
                  <div>
                    <strong>{emp.assignedTaskCount ?? 0}</strong>
                    <small>Tasks</small>
                  </div>
                  <div>
                    <strong
                      className={
                        ['Absent', 'Late'].includes(
                          employeeTodayLabel(todayAttendance[emp.id])
                        )
                          ? 'employee-status-attention'
                          : ''
                      }
                    >
                      {todayAttendance[emp.id]
                        ? employeeTodayLabel(todayAttendance[emp.id])
                        : '—'}
                    </strong>
                    <small>Today</small>
                  </div>
                </div>
                <div className="employee-directory-actions">
                  <Link
                    className="btn btn-sm"
                    to={`/tasks?assigneeId=${emp.id}`}
                  >
                    View Assigned Tasks
                  </Link>
                </div>
                {isAdmin && (
                  <details className="employee-manage-menu">
                    <summary aria-label={`Manage ${emp.name}`}>
                      <MoreHorizontal size={16} />
                    </summary>
                    <div className="employee-admin-actions">
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => setEditing(emp)}
                      >
                        <Pencil size={13} />
                        Edit
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => issueReset(emp)}
                      >
                        Reset password
                      </button>
                      {emp.status === 'active' ? (
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={isSelf}
                          title={
                            isSelf
                              ? 'You cannot deactivate your own account'
                              : undefined
                          }
                          onClick={() =>
                            setConfirming({
                              employee: emp,
                              status: 'inactive',
                              title: 'Deactivate employee',
                              message: `${emp.name} will be signed out and unable to log in until reactivated. Their work records are kept.`,
                              confirmLabel: 'Deactivate',
                              danger: true,
                            })
                          }
                        >
                          <UserX size={13} />
                          Deactivate
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() =>
                            setConfirming({
                              employee: emp,
                              status: 'active',
                              title: 'Activate employee',
                              message: `${emp.name} will be able to log in again.`,
                              confirmLabel: 'Activate',
                              danger: false,
                            })
                          }
                        >
                          <UserCheck size={13} />
                          Activate
                        </button>
                      )}
                    </div>
                  </details>
                )}
              </article>
            );
          })}
        </div>
      )}

      <Pagination
        pagination={data.pagination}
        onChange={(page) => setFilter({ page })}
      />

      {isAdmin && editing && (
        <EmployeeForm
          employee={editing.id ? editing : null}
          departments={departments}
          roles={roles}
          onClose={() => setEditing(null)}
          onSaved={handleSaved}
        />
      )}

      {isAdmin && confirming && (
        <ConfirmDialog
          title={confirming.title}
          message={confirming.message}
          confirmLabel={confirming.confirmLabel}
          danger={confirming.danger}
          onConfirm={() => changeStatus(confirming.employee, confirming.status)}
          onClose={() => setConfirming(null)}
        />
      )}
      {resetLink && (
        <Modal title="Password reset link" onClose={() => setResetLink('')}>
          <p>
            Share this one-time link with the employee. It expires in one hour.
          </p>
          <input
            className="input"
            readOnly
            value={resetLink}
            aria-label="Password reset link"
          />
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => navigator.clipboard.writeText(resetLink)}
          >
            Copy link
          </button>
        </Modal>
      )}
    </div>
  );
}
