import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ClipboardCheck, RefreshCw, RotateCcw, Users } from 'lucide-react';

import dashboardApi from '../../services/dashboardApi';
import { apiErrorMessage } from '../../services/api';
import { formatDateTime } from '../../utils/format';
import Modal from '../Modal';
import SmmAdminOverview from './SmmAdminOverview';
import SmmEmployeeTable from './SmmEmployeeTable';
import SmmEmployeePerformance from './SmmEmployeePerformance';
import SmmClientMonitoring from './SmmClientMonitoring';
import SmmDailyChecklistMonitoring from './SmmDailyChecklistMonitoring';
import SmmContentOverview from './SmmContentOverview';
import SmmTaskOverview from './SmmTaskOverview';
import SmmChecklistModal from './SmmChecklistModal';

const localToday = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

const TABS = [
  { key: 'team', label: 'SMM Employees' },
  { key: 'performance', label: 'Performance' },
  { key: 'clients', label: 'Client Monitoring' },
  { key: 'checklists', label: 'Daily Checklists' },
  { key: 'content', label: 'Content Workflow' },
  { key: 'tasks', label: 'SMM Tasks' },
];

const TASK_STATUS_OPTIONS = [
  { value: '', label: 'All Task Statuses' },
  { value: 'to_do', label: 'To Do' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'waiting', label: 'Waiting' },
  { value: 'pending_approval', label: 'Pending Approval' },
  { value: 'revision_required', label: 'Revision Required' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
];

const INITIAL_FILTERS = () => ({
  employeeId: '',
  clientId: '',
  status: '',
  date: localToday(),
  dateFrom: '',
  dateTo: '',
});

export default function SmmAdminSection() {
  const [filters, setFilters] = useState(INITIAL_FILTERS);
  const [activeTab, setActiveTab] = useState('team');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedEmployee, setSelectedEmployee] = useState(null);
  const [inspectClient, setInspectClient] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = {
        ...(filters.employeeId ? { employee_id: filters.employeeId } : {}),
        ...(filters.clientId ? { client_id: filters.clientId } : {}),
        ...(filters.status ? { status: filters.status } : {}),
        ...(filters.date ? { date: filters.date } : {}),
        ...(filters.dateFrom ? { date_from: filters.dateFrom } : {}),
        ...(filters.dateTo ? { date_to: filters.dateTo } : {}),
      };
      const result = await dashboardApi.adminSmm(params);
      setData(result);
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not load SMM Team Management analytics.'));
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    load();
  }, [load]);

  function updateFilter(patch) {
    setFilters((prev) => ({ ...prev, ...patch }));
  }

  function resetFilters() {
    setFilters(INITIAL_FILTERS());
  }

  function handleViewPerformance(employeeId) {
    updateFilter({ employeeId: String(employeeId) });
    setActiveTab('performance');
  }

  const options = data?.options || { employees: [], clients: [] };
  const hasActiveFilters = Boolean(filters.employeeId || filters.clientId || filters.status || filters.dateFrom || filters.dateTo);

  return (
    <section className="card smm-admin-section" aria-label="SMM Team Management">
      <header className="smm-admin-header">
        <div>
          <div className="smm-admin-kicker">
            <Users size={15} aria-hidden="true" />
            <span>SMM TEAM MANAGEMENT</span>
          </div>
          <h2>Social Media Marketing Operations</h2>
          <p className="muted">
            Real-time overview of SMM employees, performance, client daily checklists, content pipeline, and assigned tasks.
          </p>
        </div>
        <div className="smm-admin-header-actions">
          <Link to={`/tasks/daily-smm?date=${filters.date}`} className="btn btn-sm">
            <ClipboardCheck size={14} /> Daily SMM Board
          </Link>
          <button type="button" className="btn btn-sm" onClick={load} disabled={loading}>
            <RefreshCw size={14} className={loading ? 'smm-spinning' : ''} /> Refresh
          </button>
        </div>
      </header>

      {error && <div className="alert alert-error" role="alert">{error}</div>}

      <SmmAdminOverview
        overview={data?.overview}
        loading={loading}
        onSelectTab={setActiveTab}
      />

      <div className="smm-admin-filters" role="region" aria-label="SMM filters">
        <label className="smm-filter-field">
          <span>Employee</span>
          <select
            className="select select-sm"
            value={filters.employeeId}
            onChange={(e) => updateFilter({ employeeId: e.target.value })}
          >
            <option value="">All SMM Employees</option>
            {(options.employees || []).map((emp) => (
              <option key={emp.id} value={emp.id}>{emp.name}</option>
            ))}
          </select>
        </label>

        <label className="smm-filter-field">
          <span>Client</span>
          <select
            className="select select-sm"
            value={filters.clientId}
            onChange={(e) => updateFilter({ clientId: e.target.value })}
          >
            <option value="">All Active Clients</option>
            {(options.clients || []).map((client) => (
              <option key={client.id} value={client.id}>{client.name}</option>
            ))}
          </select>
        </label>

        <label className="smm-filter-field">
          <span>Task Status</span>
          <select
            className="select select-sm"
            value={filters.status}
            onChange={(e) => updateFilter({ status: e.target.value })}
          >
            {TASK_STATUS_OPTIONS.map((opt) => (
              <option key={opt.value || 'all'} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </label>

        <label className="smm-filter-field">
          <span>Checklist Date</span>
          <input
            type="date"
            className="input input-sm"
            value={filters.date}
            onChange={(e) => updateFilter({ date: e.target.value || localToday() })}
          />
        </label>

        <label className="smm-filter-field">
          <span>From</span>
          <input
            type="date"
            className="input input-sm"
            value={filters.dateFrom}
            onChange={(e) => updateFilter({ dateFrom: e.target.value })}
          />
        </label>

        <label className="smm-filter-field">
          <span>To</span>
          <input
            type="date"
            className="input input-sm"
            value={filters.dateTo}
            onChange={(e) => updateFilter({ dateTo: e.target.value })}
          />
        </label>

        {hasActiveFilters && (
          <button type="button" className="btn btn-sm smm-reset-btn" onClick={resetFilters}>
            <RotateCcw size={13} /> Reset
          </button>
        )}
      </div>

      <nav className="smm-admin-tabs" role="tablist" aria-label="SMM monitoring sections">
        {TABS.map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.key}
            className={`smm-admin-tab ${activeTab === tab.key ? 'active' : ''}`}
            onClick={() => setActiveTab(tab.key)}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      <div className="smm-admin-panel">
        {loading && !data ? (
          <div className="empty">Loading SMM Team Management data…</div>
        ) : (
          <>
            {activeTab === 'team' && (
              <SmmEmployeeTable
                employees={data?.employees || []}
                date={filters.date}
                onViewEmployee={setSelectedEmployee}
                onViewPerformance={handleViewPerformance}
              />
            )}
            {activeTab === 'performance' && (
              <SmmEmployeePerformance employees={data?.employees || []} />
            )}
            {activeTab === 'clients' && (
              <SmmClientMonitoring
                clients={data?.clients || []}
                date={filters.date}
                onInspectChecklist={setInspectClient}
              />
            )}
            {activeTab === 'checklists' && (
              <SmmDailyChecklistMonitoring
                dailyChecklists={data?.dailyChecklists}
                date={filters.date}
                onInspectChecklist={setInspectClient}
              />
            )}
            {activeTab === 'content' && (
              <SmmContentOverview content={data?.content} />
            )}
            {activeTab === 'tasks' && (
              <SmmTaskOverview tasks={data?.tasks} />
            )}
          </>
        )}
      </div>

      {selectedEmployee && (
        <Modal
          title={`${selectedEmployee.name} — SMM Employee Profile`}
          onClose={() => setSelectedEmployee(null)}
          width={620}
          footer={(
            <div className="smm-modal-footer">
              <Link
                to={`/employees?search=${encodeURIComponent(selectedEmployee.name)}`}
                className="btn btn-sm"
                onClick={() => setSelectedEmployee(null)}
              >
                Open in Employees
              </Link>
              <Link
                to={`/attendance/employees/${selectedEmployee.id}`}
                className="btn btn-sm"
                onClick={() => setSelectedEmployee(null)}
              >
                Attendance History
              </Link>
              <Link
                to={`/tasks?assigneeId=${selectedEmployee.id}`}
                className="btn btn-primary btn-sm"
                onClick={() => setSelectedEmployee(null)}
              >
                View Assigned Tasks
              </Link>
            </div>
          )}
        >
          <div className="smm-emp-modal-grid">
            <div><small>Employee ID</small><strong>{selectedEmployee.employeeCode || selectedEmployee.username}</strong></div>
            <div><small>Department</small><strong>{selectedEmployee.department || 'SMM'}</strong></div>
            <div><small>Designation</small><strong>{selectedEmployee.designation || 'SMM Executive'}</strong></div>
            <div><small>Account Status</small><strong>{selectedEmployee.status}</strong></div>
            <div><small>Email</small><strong>{selectedEmployee.email || '—'}</strong></div>
            <div><small>Completion Rate</small><strong>{selectedEmployee.completionPercentage ?? 0}%</strong></div>
            <div><small>Total Tasks</small><strong>{selectedEmployee.totalTasks ?? 0}</strong></div>
            <div><small>Pending / In Progress</small><strong>{selectedEmployee.pendingTasks ?? 0} / {selectedEmployee.inProgressTasks ?? 0}</strong></div>
            <div><small>Completed / Overdue</small><strong>{selectedEmployee.completedTasks ?? 0} / {selectedEmployee.overdueTasks ?? 0}</strong></div>
            <div><small>Completed Today / Week</small><strong>{selectedEmployee.tasksCompletedToday ?? 0} / {selectedEmployee.tasksCompletedThisWeek ?? 0}</strong></div>
          </div>
          {selectedEmployee.assignedClients?.length > 0 && (
            <div className="smm-emp-modal-clients">
              <small>Assigned Clients</small>
              <div className="smm-client-chips">
                {selectedEmployee.assignedClients.map((client) => (
                  <Link
                    key={client.id}
                    to={`/clients/${client.id}`}
                    className="smm-client-chip"
                    onClick={() => setSelectedEmployee(null)}
                  >
                    {client.name}
                  </Link>
                ))}
              </div>
            </div>
          )}
          {selectedEmployee.lastActivity && (
            <div className="smm-emp-modal-activity">
              <small>Last Recorded Activity</small>
              <p>
                <strong>{selectedEmployee.lastActivity.action}</strong>
                {selectedEmployee.lastActivity.description ? ` — ${selectedEmployee.lastActivity.description}` : ''}
                {' '}({formatDateTime(selectedEmployee.lastActivity.createdAt)})
              </p>
            </div>
          )}
        </Modal>
      )}

      {inspectClient && (
        <SmmChecklistModal
          clientId={inspectClient.id}
          clientName={inspectClient.name}
          date={filters.date}
          onClose={() => setInspectClient(null)}
        />
      )}
    </section>
  );
}
