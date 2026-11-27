import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Pencil, Search, UserCheck, UserX, ArrowUpDown } from 'lucide-react';

import usersApi from '../services/usersApi';
import departmentsApi from '../services/departmentsApi';
import { apiErrorMessage } from '../services/api';
import useAuth from '../hooks/useAuth';
import StatusBadge from '../components/StatusBadge';
import Pagination from '../components/Pagination';
import ConfirmDialog from '../components/ConfirmDialog';
import EmployeeForm from '../components/EmployeeForm';
import { useNotice } from '../context/ToastContext';
import { Loading } from '../components/States';
import Modal from '../components/Modal';

const PAGE_SIZE = 10;

export default function Employees() {
  const { user: currentUser } = useAuth();
  const isAdmin = currentUser?.role?.name === 'admin';
  const [searchParams] = useSearchParams();
  const requestId = useRef(0);

  const [data, setData] = useState({ users: [], pagination: null });
  const [registrationRequests, setRegistrationRequests] = useState([]);
  const [requestsLoading, setRequestsLoading] = useState(false);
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
  const [viewing, setViewing] = useState(null);

  const loadRegistrationRequests = useCallback(async () => {
    if (!isAdmin) return;
    setRequestsLoading(true);
    try {
      const result = await usersApi.registrationRequests();
      setRegistrationRequests(result.requests || []);
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not load employee registration requests'));
    } finally {
      setRequestsLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    loadRegistrationRequests();
  }, [loadRegistrationRequests]);

  // Dropdown options are fetched once — they do not change as filters change.
  useEffect(() => {
    Promise.all([isAdmin ? departmentsApi.list() : Promise.resolve([]), isAdmin ? usersApi.roles() : Promise.resolve([])])
      .then(([depts, roleList]) => {
        setDepartments(depts);
        setRoles(roleList);
      })
      .catch((err) => setError(apiErrorMessage(err, 'Could not load form options')));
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
        if (value !== '' && value !== null && value !== undefined) params[key] = value;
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

  function toggleSort(field) {
    setFilter({
      sortBy: field,
      sortDir: filters.sortBy === field && filters.sortDir === 'asc' ? 'desc' : 'asc',
    });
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
      setResetLink(`${window.location.origin}/credential-setup?purpose=password_reset&token=${encodeURIComponent(result.resetToken)}`);
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not create a password reset link'));
    }
  }

  async function reviewRegistration(employee, decision) {
    if (decision === 'reject' && !window.confirm(`Reject the registration request from ${employee.name}?`)) return;
    try {
      await usersApi.decideRegistration(employee.id, decision);
      setNotice(decision === 'approve' ? `${employee.name} can now sign in.` : `${employee.name}'s request was rejected.`);
      await loadRegistrationRequests();
      await load(filters);
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not review the registration request'));
    }
  }

  const sortIcon = (field) =>
    filters.sortBy === field ? (filters.sortDir === 'asc' ? ' ↑' : ' ↓') : '';

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Employees</h1>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 14 }}>
            {isAdmin ? 'Create employee invitations and manage team access.' : 'Employees in your department.'}
          </p>
        </div>
        {isAdmin && <button type="button" className="btn btn-primary" onClick={() => setEditing({})}>
          <Plus size={15} />
          New employee
        </button>}
      </div>
      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}

      {isAdmin && <section className="card registration-requests" aria-labelledby="registration-requests-heading">
        <div className="registration-requests-head">
          <div><h2 id="registration-requests-heading">Employee registration requests</h2><p className="muted">Approve an employee before they can sign in.</p></div>
          <span className="badge">{registrationRequests.length} pending</span>
        </div>
        {requestsLoading ? <Loading block /> : registrationRequests.length === 0 ? <p className="empty">No employee registrations are waiting for approval.</p> : <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Name</th><th>Email</th><th>Username</th><th>Department</th><th>Requested</th><th>Review</th></tr></thead>
            <tbody>{registrationRequests.map((request) => <tr key={request.id}>
              <td>{request.name}</td><td>{request.email}</td><td>{request.username}</td><td>{request.department?.name || '—'}</td>
              <td>{request.createdAt ? new Date(request.createdAt).toLocaleDateString() : '—'}</td>
              <td className="registration-review-actions"><button type="button" className="btn btn-sm btn-primary" onClick={() => reviewRegistration(request, 'approve')}><UserCheck size={13} /> Approve</button><button type="button" className="btn btn-sm btn-danger" onClick={() => reviewRegistration(request, 'reject')}><UserX size={13} /> Reject</button></td>
            </tr>)}</tbody>
          </table>
        </div>}
      </section>}

      <div className="toolbar">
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
            placeholder="Search name, username, email, code…"
            value={filters.search}
            onChange={(e) => setFilter({ search: e.target.value })}
            aria-label="Search employees"
          />
        </div>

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

        {(filters.search || filters.departmentId || filters.roleId || filters.status) && (
          <button
            type="button"
            className="btn"
            onClick={() =>
              setFilter({ search: '', departmentId: '', roleId: '', status: '' })
            }
          >
            Clear filters
          </button>
        )}
      </div>

      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th className="sortable" onClick={() => toggleSort('employeeCode')}>
                Code{sortIcon('employeeCode')}
              </th>
              <th className="sortable" onClick={() => toggleSort('name')}>
                <ArrowUpDown size={11} style={{ verticalAlign: -1 }} /> Name{sortIcon('name')}
              </th>
              <th>Username</th>
              <th>Email</th>
              <th>Department</th>
              <th>Role</th>
              <th className="sortable" onClick={() => toggleSort('status')}>
                Status{sortIcon('status')}
              </th>
              <th aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr>
                <td colSpan={8}><Loading block /></td>
              </tr>
            )}
            {!loading && data.users.length === 0 && (
              <tr>
                <td colSpan={8} className="empty">
                  No employees match these filters.
                </td>
              </tr>
            )}
            {!loading &&
              data.users.map((emp) => {
                const isSelf = emp.id === currentUser?.id;
                return (
                  <tr key={emp.id}>
                    <td className="muted">{emp.employeeCode || '—'}</td>
                    <td style={{ fontWeight: 600 }}>
                      {emp.name}
                      {isSelf && (
                        <span className="muted" style={{ fontWeight: 400 }}>
                          {' '}
                          (you)
                        </span>
                      )}
                      {emp.designation && (
                        <div className="muted" style={{ fontWeight: 400, fontSize: 12 }}>
                          {emp.designation}
                        </div>
                      )}
                    </td>
                    <td className="muted">{emp.username}</td>
                    <td className="muted">{emp.email}</td>
                    <td>{emp.department?.name || <span className="muted">—</span>}</td>
                    <td>
                      <span className="badge badge-role">{emp.role.name}</span>
                    </td>
                    <td>
                      <StatusBadge status={emp.status} />
                    </td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <button type="button" className="btn btn-sm" onClick={() => setViewing(emp)}>View</button>{' '}
                      {isAdmin && <><button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => setEditing(emp)}
                        aria-label={`Edit ${emp.name}`}
                      >
                        <Pencil size={13} />
                        Edit
                      </button>{' '}
                      <button type="button" className="btn btn-sm" onClick={() => issueReset(emp)}>Reset password</button>{' '}
                      {emp.status === 'active' ? (
                        <button
                          type="button"
                          className="btn btn-sm"
                          // Deactivating yourself is refused by the API anyway;
                          // disabling it here explains why before the click.
                          disabled={isSelf}
                          title={isSelf ? 'You cannot deactivate your own account' : undefined}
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
                      )}</>}
                    </td>
                  </tr>
                );
              })}
          </tbody>
        </table>
      </div>

      <Pagination pagination={data.pagination} onChange={(page) => setFilter({ page })} />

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
      {resetLink && <Modal title="Password reset link" onClose={() => setResetLink('')}>
        <p>Share this one-time link with the employee. It expires in one hour.</p>
        <input className="input" readOnly value={resetLink} aria-label="Password reset link" />
        <button type="button" className="btn btn-primary" onClick={() => navigator.clipboard.writeText(resetLink)}>Copy link</button>
      </Modal>}
      {viewing && <Modal title={viewing.name} onClose={() => setViewing(null)}>
        <dl className="detail-list">
          <dt>Employee ID</dt><dd>{viewing.employeeCode || '—'}</dd>
          <dt>Work email</dt><dd>{viewing.email}</dd>
          <dt>Username</dt><dd>{viewing.username}</dd>
          <dt>Department</dt><dd>{viewing.department?.name || 'Unassigned'}</dd>
          <dt>Role</dt><dd>{viewing.role?.name}</dd>
          <dt>Designation</dt><dd>{viewing.designation || '—'}</dd>
          <dt>Account status</dt><dd>{viewing.status}</dd>
          <dt>Joining date</dt><dd>{viewing.joiningDate ? String(viewing.joiningDate).slice(0, 10) : '—'}</dd>
        </dl>
      </Modal>}
    </div>
  );
}
