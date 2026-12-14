import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  ArrowUpRight,
  ClipboardCheck,
  Pencil,
  RefreshCw,
  Search,
} from 'lucide-react';

import departmentsApi from '../services/departmentsApi';
import usersApi from '../services/usersApi';
import projectsApi from '../services/projectsApi';
import tasksApi from '../services/tasksApi';
import { apiErrorMessage } from '../services/api';
import useAuth from '../hooks/useAuth';
import Modal from '../components/Modal';
import Pill from '../components/Pill';
import ProgressBar from '../components/ProgressBar';
import StatusBadge from '../components/StatusBadge';
import { useNotice } from '../context/ToastContext';
import { Loading } from '../components/States';
import { PROJECT_STATUS, PRIORITY } from '../constants/labels';
import { departmentClass } from '../constants/contentDepartments';
import { formatDate } from '../utils/format';

const schema = z.object({ description: z.string().trim().max(255).optional() });

const departmentLabels = {
  SMM: 'Social Media Marketing',
  SEO: 'Search Engine Optimization',
  'Web Development': 'Web Development',
  Videography: 'Videography & Shoots',
  'Video Editing': 'Video Editing & Post',
};

const departmentCodes = {
  SMM: 'SMM',
  SEO: 'SEO',
  'Web Development': 'WEB',
  Videography: 'VDO',
  'Video Editing': 'EDT',
};

const initials = (name = '') =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('') || '?';

const taskStatusClass = (status = '') => {
  const normalized = status.toLowerCase().replace(/[\s-]+/g, '_');
  if (normalized === 'completed' || normalized === 'complete')
    return 'completed';
  if (normalized === 'pending_approval' || normalized === 'revision_required')
    return 'review';
  return 'in_progress';
};

const taskStatusLabel = (status = '') =>
  ({
    to_do: 'To Do',
    in_progress: 'In Progress',
    waiting: 'Waiting',
    pending_approval: 'Review',
    revision_required: 'Revision',
    completed: 'Completed',
    cancelled: 'Cancelled',
  })[status] ||
  status ||
  'To Do';

export default function Departments() {
  const { hasRole } = useAuth();
  const isAdmin = hasRole('admin');
  const [searchParams, setSearchParams] = useSearchParams();
  const [departments, setDepartments] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const setNotice = useNotice();
  const [editing, setEditing] = useState(null);
  const [selectedId, setSelectedId] = useState(() => {
    const raw = searchParams.get('departmentId');
    return raw ? Number(raw) : null;
  });
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');

  const paramDeptId = searchParams.get('departmentId');
  const paramDeptName = searchParams.get('department');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await departmentsApi.list();
      setDepartments(list);
      setSelectedId((prev) => {
        if (
          paramDeptId &&
          list.some((d) => String(d.id) === String(paramDeptId))
        )
          return Number(paramDeptId);
        if (paramDeptName) {
          const match = list.find(
            (d) => d.name.toLowerCase() === paramDeptName.trim().toLowerCase()
          );
          if (match) return match.id;
        }
        if (prev && list.some((d) => d.id === prev)) return prev;
        return list.length ? list[0].id : null;
      });
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not load departments'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!departments.length) return;
    if (
      paramDeptId &&
      departments.some((d) => String(d.id) === String(paramDeptId))
    ) {
      setSelectedId(Number(paramDeptId));
    } else if (paramDeptName) {
      const match = departments.find(
        (d) => d.name.toLowerCase() === paramDeptName.trim().toLowerCase()
      );
      if (match) setSelectedId(match.id);
    }
  }, [paramDeptId, paramDeptName, departments]);

  useEffect(() => {
    load();
  }, [load]);

  const filteredDepartments = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return departments;
    return departments.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        (departmentLabels[d.name] || '').toLowerCase().includes(q) ||
        (departmentCodes[d.name] || '').toLowerCase().includes(q) ||
        (d.description || '').toLowerCase().includes(q)
    );
  }, [departments, search]);

  const selectedDepartment = useMemo(
    () =>
      departments.find((d) => d.id === selectedId) ||
      filteredDepartments[0] ||
      null,
    [departments, filteredDepartments, selectedId]
  );

  function selectDepartment(dept) {
    setSelectedId(dept.id);
    const next = new URLSearchParams(searchParams);
    next.set('departmentId', String(dept.id));
    next.delete('department');
    setSearchParams(next, { replace: true });
  }

  useEffect(() => {
    if (!selectedDepartment) {
      setDetail(null);
      return undefined;
    }
    let active = true;
    setDetailLoading(true);
    setDetailError('');
    Promise.all([
      usersApi.list({ departmentId: selectedDepartment.id, limit: 100 }),
      projectsApi.list({ departmentId: selectedDepartment.id, limit: 50 }),
      tasksApi.list({ departmentId: selectedDepartment.id, limit: 100 }),
    ])
      .then(([userData, projectData, taskData]) => {
        if (active) {
          setDetail({
            users: userData.users || [],
            projects: projectData.projects || [],
            tasks: taskData.tasks || [],
          });
        }
      })
      .catch((err) => {
        if (active)
          setDetailError(
            apiErrorMessage(
              err,
              'Could not load department members, projects, and work'
            )
          );
      })
      .finally(() => {
        if (active) setDetailLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedDepartment]);

  function handleSaved(message) {
    setEditing(null);
    setNotice(message);
    load();
  }

  return (
    <div className="departments-page">
      <div className="page-head">
        <div>
          <h1>Departments</h1>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 14 }}>
            Operational breakdown across all {departments.length || 5} Sage GFX
            service divisions
          </p>
        </div>
        <div className="departments-head-actions">
          <label className="editor-search department-search-box">
            <Search size={14} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search department..."
              aria-label="Search department"
            />
          </label>
          <button
            type="button"
            className="btn btn-sm"
            onClick={load}
            disabled={loading}
          >
            <RefreshCw size={14} className={loading ? 'smm-spinning' : ''} />{' '}
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}

      <div className="department-card-grid">
        {loading ? (
          <Loading block />
        ) : filteredDepartments.length === 0 ? (
          <p className="empty">
            {search
              ? 'No departments match your search.'
              : 'No departments yet.'}
          </p>
        ) : (
          filteredDepartments.map((dept) => {
            const pct = dept.completionRate ?? 0;
            const selected = selectedDepartment?.id === dept.id;
            return (
              <button
                type="button"
                className={`department-select-card ${departmentClass(dept.name)}${selected ? ' selected' : ''}`}
                key={dept.id}
                onClick={() => selectDepartment(dept)}
                aria-pressed={selected}
              >
                <span className="department-select-card-top">
                  <span className="department-code-wrap">
                    <i className="department-dot" aria-hidden="true" />
                    <b className="department-code">
                      {departmentCodes[dept.name] ||
                        dept.name.slice(0, 3).toUpperCase()}
                    </b>
                  </span>
                  <span className="department-rate-pill">{pct}% done</span>
                </span>

                <strong className="department-full-name">
                  {departmentLabels[dept.name] || dept.name}
                </strong>
                <p className="department-card-desc">
                  {dept.description ||
                    `${dept.name} delivery and client execution division.`}
                </p>

                <span className="department-select-card-counts">
                  <span>
                    <b>{dept.employeeCount ?? 0}</b> members
                  </span>
                  <span>
                    <b>{dept.projectCount ?? 0}</b> projects
                  </span>
                  <span>
                    <b>{dept.openTasks ?? 0}</b> open
                  </span>
                  {(dept.overdueTasks ?? 0) > 0 && (
                    <span className="department-overdue-pill">
                      {dept.overdueTasks} late
                    </span>
                  )}
                </span>

                <div className="daily-smm-progress-track">
                  <span style={{ width: `${pct}%` }} />
                </div>

                <span className="department-select-card-actions">
                  <span>
                    {selected ? 'Selected division' : 'Inspect division'}
                  </span>
                  <span aria-hidden="true">→</span>
                </span>
              </button>
            );
          })
        )}
      </div>

      {selectedDepartment && (
        <section
          className={`card department-detail-panel ${departmentClass(selectedDepartment.name)}`}
        >
          <div className="department-detail-heading">
            <div>
              <div className="department-detail-title-row">
                <i className="department-dot" aria-hidden="true" />
                <h2>
                  {departmentLabels[selectedDepartment.name] ||
                    selectedDepartment.name}
                </h2>
                <span className="pill pill-info">
                  {departmentCodes[selectedDepartment.name] ||
                    selectedDepartment.name}
                </span>
                {selectedDepartment.managers?.map((m) => (
                  <span key={m.id} className="pill pill-muted">
                    Lead: {m.name}
                  </span>
                ))}
              </div>
              <p className="muted">
                {selectedDepartment.description ||
                  'Team members, active projects, and task pipeline.'}
              </p>
            </div>

            <div className="department-detail-actions">
              {selectedDepartment.name === 'SMM' && (
                <Link to="/tasks/daily-smm" className="btn btn-sm">
                  <ClipboardCheck size={14} /> Daily SMM Checklists
                </Link>
              )}
              <Link
                to={`/tasks?departmentId=${selectedDepartment.id}&create=1`}
                className="btn btn-sm"
              >
                Assign Task <ArrowUpRight size={14} />
              </Link>
              {isAdmin && (
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => setEditing(selectedDepartment)}
                >
                  <Pencil size={13} /> Edit Description
                </button>
              )}
            </div>
          </div>

          <div className="department-kpi-strip">
            <div>
              <small>ACTIVE MEMBERS</small>
              <strong>{selectedDepartment.employeeCount ?? 0}</strong>
            </div>
            <div>
              <small>ACTIVE PROJECTS</small>
              <strong>{selectedDepartment.activeProjectCount ?? 0}</strong>
            </div>
            <div>
              <small>TOTAL TASKS</small>
              <strong>{selectedDepartment.totalTasks ?? 0}</strong>
            </div>
            <div>
              <small>IN PROGRESS</small>
              <strong>{selectedDepartment.inProgressTasks ?? 0}</strong>
            </div>
            <div>
              <small>COMPLETED</small>
              <strong>{selectedDepartment.completedTasks ?? 0}</strong>
            </div>
            <div>
              <small>OVERDUE</small>
              <strong
                className={
                  selectedDepartment.overdueTasks ? 'overdue-text' : ''
                }
              >
                {selectedDepartment.overdueTasks ?? 0}
              </strong>
            </div>
            <div>
              <small>COMPLETION</small>
              <strong>{selectedDepartment.completionRate ?? 0}%</strong>
            </div>
          </div>

          {detailError && (
            <div className="alert alert-error" role="alert">
              {detailError}
            </div>
          )}

          {detailLoading ? (
            <Loading block />
          ) : (
            detail && (
              <div className="department-detail-grid">
                <section>
                  <div className="department-section-head">
                    <h3>
                      Team members{' '}
                      <span className="badge">{detail.users.length}</span>
                    </h3>
                    <Link to="/employees" className="link small-link">
                      Directory
                    </Link>
                  </div>
                  {detail.users.length ? (
                    <ul className="list-plain">
                      {detail.users.map((member) => (
                        <li
                          className="department-detail-row department-member-row"
                          key={member.id}
                        >
                          <span
                            className={`department-avatar department-avatar-${member.status === 'active' ? 'active' : 'inactive'}`}
                            aria-hidden="true"
                          >
                            {initials(member.name)}
                          </span>
                          <span className="department-member-copy">
                            <Link
                              to={`/tasks?assigneeId=${member.id}`}
                              className="link"
                            >
                              <strong>{member.name}</strong>
                            </Link>
                            <small>
                              {member.designation ||
                                (member.role?.name === 'department_manager'
                                  ? 'Department Admin'
                                  : 'Employee')}
                            </small>
                          </span>
                          <StatusBadge status={member.status} />
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="muted">
                      No employees assigned to this department.
                    </p>
                  )}
                </section>

                <section>
                  <div className="department-section-head">
                    <h3>
                      Projects{' '}
                      <span className="badge">{detail.projects.length}</span>
                    </h3>
                    <Link to="/projects" className="link small-link">
                      All projects
                    </Link>
                  </div>
                  {detail.projects.length ? (
                    <ul className="list-plain">
                      {detail.projects.slice(0, 8).map((proj) => {
                        const pct = proj.taskCount
                          ? Math.round(
                              (proj.completedTaskCount / proj.taskCount) * 100
                            )
                          : 0;
                        return (
                          <li
                            className="department-detail-row department-project-mini"
                            key={proj.id}
                          >
                            <div className="department-project-mini-top">
                              <Link
                                className="department-task-link"
                                to={`/projects/${proj.id}`}
                              >
                                {proj.name}
                              </Link>
                              <Pill map={PROJECT_STATUS} value={proj.status} />
                            </div>
                            <small className="muted">
                              {proj.client?.name || 'No client'}
                              {proj.endDate
                                ? ` · Due ${formatDate(proj.endDate)}`
                                : ''}
                              {` · ${pct}%`}
                            </small>
                            <ProgressBar
                              percent={pct}
                              label={`${proj.name} progress`}
                            />
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <p className="muted">
                      No projects found for this department.
                    </p>
                  )}
                </section>

                <section>
                  <div className="department-section-head">
                    <h3>
                      Department tasks{' '}
                      <span className="badge">{detail.tasks.length}</span>
                    </h3>
                    <Link
                      to={`/tasks?departmentId=${selectedDepartment.id}`}
                      className="link small-link"
                    >
                      All tasks
                    </Link>
                  </div>
                  {detail.tasks.length ? (
                    <ul className="list-plain">
                      {detail.tasks.slice(0, 10).map((task) => (
                        <li
                          className="department-detail-row department-task-row"
                          key={task.id}
                        >
                          <span className="department-task-copy">
                            <Link
                              className="department-task-link"
                              to={`/tasks/${task.id}`}
                            >
                              {task.title}
                            </Link>
                            <small>
                              {task.assignee?.name || 'Unassigned'}
                              {task.dueDate
                                ? ` · Due ${formatDate(task.dueDate)}`
                                : ''}
                              {task.isOverdue ? ' · Overdue' : ''}
                            </small>
                          </span>
                          <div className="department-task-badges">
                            <Pill map={PRIORITY} value={task.priority} />
                            <span
                              className={`department-task-status ${taskStatusClass(task.status)}`}
                            >
                              {taskStatusLabel(task.status)}
                            </span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="muted">No tasks found for this department.</p>
                  )}
                </section>
              </div>
            )
          )}
        </section>
      )}

      {editing && (
        <DepartmentForm
          department={editing}
          onClose={() => setEditing(null)}
          onSaved={handleSaved}
        />
      )}
    </div>
  );
}

function DepartmentForm({ department, onClose, onSaved }) {
  const [serverError, setServerError] = useState(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      description: department?.description ?? '',
    },
  });

  async function onSubmit(values) {
    setServerError(null);
    try {
      await departmentsApi.update(department.id, values);
      onSaved(`Department ${department.name} updated.`);
    } catch (err) {
      setServerError(apiErrorMessage(err, 'Could not save the department'));
    }
  }

  return (
    <Modal
      title={`Edit ${department.name}`}
      onClose={onClose}
      width={460}
      footer={
        <>
          <button
            type="button"
            className="btn"
            onClick={onClose}
            disabled={isSubmitting}
          >
            Cancel
          </button>
          <button
            type="submit"
            form="department-form"
            className="btn btn-primary"
            disabled={isSubmitting}
          >
            {isSubmitting ? 'Saving…' : 'Save'}
          </button>
        </>
      }
    >
      {serverError && (
        <div className="alert alert-error" role="alert">
          {serverError}
        </div>
      )}

      <form id="department-form" onSubmit={handleSubmit(onSubmit)} noValidate>
        <div className="field">
          <label>Department</label>
          <input className="input" value={department.name} readOnly />
        </div>

        <div className="field">
          <label htmlFor="dept-desc">Description</label>
          <input
            id="dept-desc"
            className="input"
            placeholder="Short summary of department responsibilities"
            {...register('description')}
          />
          {errors.description && (
            <span className="field-error">{errors.description.message}</span>
          )}
        </div>
      </form>
    </Modal>
  );
}
