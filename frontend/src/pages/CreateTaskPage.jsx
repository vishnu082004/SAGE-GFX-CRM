import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  FileText,
  Save,
  Send,
  UserCheck,
} from 'lucide-react';

import tasksApi from '../services/tasksApi';
import clientsApi from '../services/clientsApi';
import projectsApi from '../services/projectsApi';
import departmentsApi from '../services/departmentsApi';
import usersApi from '../services/usersApi';
import contentApi from '../services/contentApi';
import { apiErrorMessage } from '../services/api';
import { useNotice } from '../context/ToastContext';
import useAuth from '../hooks/useAuth';
import { PRIORITY, optionsOf } from '../constants/labels';

const EDITOR_CONTENT_TYPES = [
  { label: 'Instagram Reel', departmentHint: 'Video Editing' },
  { label: 'YouTube Video', departmentHint: 'Video Editing' },
  { label: 'Short / Reels Cut', departmentHint: 'Video Editing' },
  { label: 'Video Shoot / Footage', departmentHint: 'Videography' },
  { label: 'Carousel', departmentHint: 'SMM' },
  { label: 'Static Post / Poster', departmentHint: 'SMM' },
  { label: 'Story Frames', departmentHint: 'SMM' },
];

const SMM_CONTENT_TYPES = [
  { label: 'Monthly Content Plan', departmentHint: 'SMM' },
  { label: 'Caption & Hashtag Prep', departmentHint: 'SMM' },
  { label: 'Client Approval Follow-up', departmentHint: 'SMM' },
  { label: 'Reels & Post Scheduling', departmentHint: 'SMM' },
  { label: 'Daily Checklist & Publishing', departmentHint: 'SMM' },
  { label: 'Monthly Analytics Report', departmentHint: 'SMM' },
];

const initials = (name = '') =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase() || '?';
const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const addDaysStr = (days) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export default function CreateTaskPage({ mode = 'editor' }) {
  const isEditorMode = mode === 'editor';
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const setNotice = useNotice();
  const { user, hasRole } = useAuth();
  const isSmmUser =
    (user?.department?.name || '').trim().toLowerCase() === 'smm';
  const isAdmin = hasRole('admin');

  const contentTypes = isEditorMode ? EDITOR_CONTENT_TYPES : SMM_CONTENT_TYPES;
  const [options, setOptions] = useState({
    clients: [],
    projects: [],
    departments: [],
    users: [],
    contentItems: [],
  });
  const [loadingOptions, setLoadingOptions] = useState(true);
  const [error, setError] = useState('');
  const [savingMode, setSavingMode] = useState('');
  const [showAllAssignees, setShowAllAssignees] = useState(false);

  const [form, setForm] = useState({
    title: '',
    clientId: searchParams.get('clientId') || '',
    projectId: searchParams.get('projectId') || '',
    contentType: contentTypes[0].label,
    departmentId: '',
    assigneeId: '',
    contentId: '',
    syncToContentCalendar: isEditorMode,
    platform: 'Instagram',
    assetLink: '',
    priority: isEditorMode ? 'high' : 'medium',
    status: 'to_do',
    startDate: todayStr(),
    dueDate: addDaysStr(2),
    notes: '',
    taskCode: '',
  });

  useEffect(() => {
    let alive = true;
    setLoadingOptions(true);
    Promise.all([
      clientsApi.options(),
      projectsApi.options(),
      departmentsApi.list(),
      usersApi.options(),
      isEditorMode
        ? contentApi.list().catch(() => ({ items: [] }))
        : Promise.resolve({ items: [] }),
    ])
      .then(([clients, projects, departments, users, contentRes]) => {
        if (!alive) return;
        setOptions({
          clients,
          projects,
          departments,
          users,
          contentItems: contentRes?.items || [],
        });
        const hint = contentTypes[0].departmentHint;
        const matched =
          departments.find(
            (d) => d.name.toLowerCase() === hint.toLowerCase()
          ) ||
          (isSmmUser
            ? departments.find((d) => d.name.toLowerCase() === 'smm')
            : null) ||
          departments[0];
        setForm((prev) => ({
          ...prev,
          departmentId:
            prev.departmentId || (matched ? String(matched.id) : ''),
        }));
      })
      .catch((err) => {
        if (alive)
          setError(
            apiErrorMessage(
              err,
              'Could not load clients, departments, and team members.'
            )
          );
      })
      .finally(() => {
        if (alive) setLoadingOptions(false);
      });
    return () => {
      alive = false;
    };
  }, [isEditorMode, isSmmUser]);

  function onContentTypeChange(nextType) {
    const spec = contentTypes.find((c) => c.label === nextType);
    const matchedDept = spec
      ? options.departments.find(
          (d) => d.name.toLowerCase() === spec.departmentHint.toLowerCase()
        )
      : null;
    setForm((prev) => ({
      ...prev,
      contentType: nextType,
      departmentId: matchedDept ? String(matchedDept.id) : prev.departmentId,
      assigneeId: '',
    }));
  }

  const eligibleDepartments = useMemo(() => {
    if (isAdmin) return options.departments;
    if (isSmmUser)
      return options.departments.filter((d) =>
        ['smm', 'video editing', 'videography'].includes(d.name.toLowerCase())
      );
    return options.departments.filter((d) => d.id === user?.department?.id);
  }, [options.departments, isAdmin, isSmmUser, user]);

  const visibleProjects = useMemo(() => {
    if (!form.clientId) return options.projects;
    return options.projects.filter(
      (p) => String(p.clientId) === String(form.clientId)
    );
  }, [options.projects, form.clientId]);

  const visibleContentItems = useMemo(() => {
    if (!form.clientId) return options.contentItems;
    return options.contentItems.filter(
      (item) =>
        String(item.clientId || item.client?.id || '') === String(form.clientId)
    );
  }, [options.contentItems, form.clientId]);

  const eligibleAssignees = useMemo(() => {
    const byDept =
      form.departmentId && !showAllAssignees
        ? options.users.filter(
            (u) => String(u.department?.id || '') === String(form.departmentId)
          )
        : options.users;
    return byDept.length ? byDept : options.users;
  }, [options.users, form.departmentId, showAllAssignees]);

  const selectedAssignee = useMemo(
    () =>
      options.users.find((u) => String(u.id) === String(form.assigneeId)) ||
      null,
    [options.users, form.assigneeId]
  );

  async function submitTask(targetStatus) {
    setError('');
    if (!form.title.trim() || form.title.trim().length < 2) {
      setError('Task Title is required (at least 2 characters).');
      return;
    }
    if (form.startDate && form.dueDate && form.dueDate < form.startDate) {
      setError('Due Date cannot be before Start Date.');
      return;
    }
    setSavingMode(targetStatus);
    const descriptionPrefix = `${isEditorMode ? 'Content Type' : 'SMM Workflow'}: ${form.contentType}`;
    try {
      let resolvedContentId = form.contentId ? Number(form.contentId) : null;
      if (
        isEditorMode &&
        !resolvedContentId &&
        form.syncToContentCalendar &&
        form.clientId
      ) {
        const formatShort = form.contentType.toLowerCase().includes('reel')
          ? 'Reel'
          : form.contentType.toLowerCase().includes('youtube')
            ? 'YouTube'
            : form.contentType.toLowerCase().includes('short')
              ? 'Short'
              : form.contentType.toLowerCase().includes('carousel')
                ? 'Carousel'
                : form.contentType.toLowerCase().includes('story')
                  ? 'Story'
                  : 'Post';
        const clientObj = options.clients.find(
          (c) => String(c.id) === String(form.clientId)
        );
        const createdContent = await contentApi.create({
          contentDate: form.dueDate || form.startDate || todayStr(),
          startDate: form.startDate || todayStr(),
          dueDate: form.dueDate || form.startDate || todayStr(),
          clientId: Number(form.clientId),
          clientName: clientObj?.name || undefined,
          department: 'SMM',
          platform: form.platform || 'Instagram',
          contentType: formatShort,
          topic: form.title.trim(),
          assignedToId: isSmmUser ? user.id : null,
          designerId: form.assigneeId ? Number(form.assigneeId) : null,
          priority: form.priority,
          productionStatus:
            targetStatus === 'waiting' ? 'planning' : 'in_production',
          assetLink: form.assetLink.trim() || null,
          notes: form.notes.trim() || null,
        });
        resolvedContentId = createdContent?.id || null;
      }

      const payload = {
        title: form.title.trim(),
        clientId: form.clientId ? Number(form.clientId) : null,
        projectId: form.projectId ? Number(form.projectId) : null,
        departmentId: form.departmentId ? Number(form.departmentId) : null,
        assigneeId: form.assigneeId ? Number(form.assigneeId) : null,
        contentId: resolvedContentId,
        priority: form.priority,
        status: targetStatus,
        startDate: form.startDate || null,
        dueDate: form.dueDate || null,
        description: descriptionPrefix,
        notes: form.notes.trim() || null,
        taskCode: form.taskCode.trim() || null,
      };
      const created = await tasksApi.create(payload);
      setNotice(
        targetStatus === 'waiting'
          ? `${created.title} saved as draft.`
          : resolvedContentId
            ? `${created.title} assigned to editor & synced to Content Calendar.`
            : `${created.title} created and assigned.`
      );
      navigate(`/tasks/${created.id}`);
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not create task.'));
    } finally {
      setSavingMode('');
    }
  }

  return (
    <main className="page create-task-page">
      <div className="create-task-top">
        <div>
          <Link to="/tasks" className="daily-smm-back">
            <ArrowLeft size={14} /> Tasks
          </Link>
          <h1>{isEditorMode ? 'Create Editor Task' : 'Create SMM Task'}</h1>
          <p className="muted">
            {isEditorMode
              ? 'Assign creative content work to designers and video editors.'
              : 'Assign social media management, copywriting, scheduling, and client coordination work.'}
          </p>
        </div>
        <span className="create-task-id-badge">
          ID:{' '}
          {form.taskCode.trim() || (isEditorMode ? 'AUTO-EDIT' : 'AUTO-SMM')}
        </span>
      </div>

      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}

      <form
        className="create-task-stack"
        onSubmit={(e) => {
          e.preventDefault();
          submitTask(form.status);
        }}
      >
        <section className="card create-task-card">
          <header className="create-task-card-head">
            <h2>Task Information</h2>
            <span className="muted small-text">Required fields marked *</span>
          </header>
          <div className="grid-2">
            <div className="field">
              <label htmlFor="ct-title">Task Title *</label>
              <input
                id="ct-title"
                className="input"
                placeholder={
                  isEditorMode
                    ? 'e.g. Holiday Serum Launch Reel'
                    : 'e.g. December Instagram Reels Calendar'
                }
                value={form.title}
                onChange={(e) =>
                  setForm((f) => ({ ...f, title: e.target.value }))
                }
                required
              />
            </div>

            <div className="field">
              <label htmlFor="ct-client">Client Name</label>
              <select
                id="ct-client"
                className="select"
                value={form.clientId}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    clientId: e.target.value,
                    projectId: '',
                  }))
                }
              >
                <option value="">Select a client…</option>
                {options.clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="ct-type">
                {isEditorMode ? 'Content Type *' : 'Workflow Type *'}
              </label>
              <select
                id="ct-type"
                className="select"
                value={form.contentType}
                onChange={(e) => onContentTypeChange(e.target.value)}
              >
                {contentTypes.map((c) => (
                  <option key={c.label} value={c.label}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="ct-dept">Department (Auto-set by Type)</label>
              <select
                id="ct-dept"
                className="select"
                value={form.departmentId}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    departmentId: e.target.value,
                    assigneeId: '',
                  }))
                }
              >
                <option value="">Select department…</option>
                {eligibleDepartments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="ct-project">Project (Optional)</label>
              <select
                id="ct-project"
                className="select"
                value={form.projectId}
                onChange={(e) => {
                  const nextProjId = e.target.value;
                  const proj = options.projects.find(
                    (p) => String(p.id) === nextProjId
                  );
                  setForm((f) => ({
                    ...f,
                    projectId: nextProjId,
                    clientId: proj ? String(proj.clientId) : f.clientId,
                  }));
                }}
              >
                <option value="">— Independent Task —</option>
                {visibleProjects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="ct-code">Custom Task Code (Optional)</label>
              <input
                id="ct-code"
                className="input"
                placeholder="Leave blank to auto-generate (TSK...)"
                value={form.taskCode}
                onChange={(e) =>
                  setForm((f) => ({ ...f, taskCode: e.target.value }))
                }
              />
            </div>

            {isEditorMode && (
              <div className="field">
                <label htmlFor="ct-content-link">
                  Link Content Calendar Item (Optional)
                </label>
                <select
                  id="ct-content-link"
                  className="select"
                  value={form.contentId}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, contentId: e.target.value }))
                  }
                >
                  <option value="">— Create or link automatically —</option>
                  {visibleContentItems.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.topic}
                      {c.clientName ? ` · ${c.clientName}` : ''}
                      {c.platform ? ` (${c.platform})` : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {isEditorMode && !form.contentId && (
            <div
              style={{
                marginTop: 12,
                paddingTop: 12,
                borderTop: '1px solid var(--color-border)',
              }}
            >
              <label
                className="smm-toggle-check small-text"
                style={{ marginBottom: 10 }}
              >
                <input
                  type="checkbox"
                  checked={form.syncToContentCalendar}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      syncToContentCalendar: e.target.checked,
                    }))
                  }
                />
                <span>
                  Also create synced deliverable on Content Calendar &amp; Video
                  Editor queue
                </span>
              </label>
              {form.syncToContentCalendar && (
                <div className="grid-2">
                  <div className="field">
                    <label htmlFor="ct-platform">Platform</label>
                    <select
                      id="ct-platform"
                      className="select"
                      value={form.platform}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, platform: e.target.value }))
                      }
                    >
                      {[
                        'Instagram',
                        'YouTube',
                        'Facebook',
                        'LinkedIn',
                        'TikTok',
                        'X',
                      ].map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="ct-asset-link">
                      Raw Footage / Reference Link
                    </label>
                    <input
                      id="ct-asset-link"
                      type="url"
                      className="input"
                      placeholder="https://drive.google.com/drive/folders/..."
                      value={form.assetLink}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, assetLink: e.target.value }))
                      }
                    />
                  </div>
                </div>
              )}
            </div>
          )}
        </section>

        <section className="card create-task-card">
          <header className="create-task-card-head">
            <h2>Task Assignment</h2>
            <label className="smm-toggle-check small-text">
              <input
                type="checkbox"
                checked={showAllAssignees}
                onChange={(e) => setShowAllAssignees(e.target.checked)}
              />
              <span>Show all departments ({options.users.length})</span>
            </label>
          </header>

          <div className="create-task-assign-row">
            <div className="field">
              <label htmlFor="ct-assignee">Assign To *</label>
              <select
                id="ct-assignee"
                className="select"
                value={form.assigneeId}
                onChange={(e) =>
                  setForm((f) => ({ ...f, assigneeId: e.target.value }))
                }
                disabled={loadingOptions}
              >
                <option value="">
                  Select {isEditorMode ? 'editor / designer' : 'SMM assignee'}…
                </option>
                {eligibleAssignees.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                    {u.designation ? ` (${u.designation})` : ''}
                    {u.department?.name ? ` · ${u.department.name}` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="create-task-assignee-card">
              {selectedAssignee ? (
                <>
                  <span className="smm-emp-avatar">
                    {initials(selectedAssignee.name)}
                  </span>
                  <div className="create-task-assignee-meta">
                    <strong>{selectedAssignee.name}</strong>
                    <small>
                      {selectedAssignee.designation || 'Team Member'} ·{' '}
                      {selectedAssignee.department?.name || 'CRM'}
                    </small>
                  </div>
                  <span className="pill pill-info">
                    {selectedAssignee.activeTaskCount ?? 0} active tasks
                  </span>
                </>
              ) : (
                <div className="create-task-assignee-empty">
                  <UserCheck size={16} />
                  <span>
                    Select an assignee to view role &amp; active workload
                  </span>
                </div>
              )}
            </div>
          </div>

          <div className="grid-2" style={{ marginTop: 12 }}>
            <div className="field">
              <label htmlFor="ct-priority">Priority</label>
              <select
                id="ct-priority"
                className="select"
                value={form.priority}
                onChange={(e) =>
                  setForm((f) => ({ ...f, priority: e.target.value }))
                }
              >
                {optionsOf(PRIORITY).map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="ct-status">Initial Workflow Status</label>
              <select
                id="ct-status"
                className="select"
                value={form.status}
                onChange={(e) =>
                  setForm((f) => ({ ...f, status: e.target.value }))
                }
              >
                <option value="to_do">Not Started (To Do)</option>
                <option value="waiting">Draft (Waiting)</option>
              </select>
            </div>

            <div className="field">
              <label htmlFor="ct-start">Start Date *</label>
              <input
                id="ct-start"
                type="date"
                className="input"
                value={form.startDate}
                onChange={(e) =>
                  setForm((f) => ({ ...f, startDate: e.target.value }))
                }
              />
            </div>

            <div className="field">
              <label htmlFor="ct-due">Due Date *</label>
              <input
                id="ct-due"
                type="date"
                className="input"
                value={form.dueDate}
                onChange={(e) =>
                  setForm((f) => ({ ...f, dueDate: e.target.value }))
                }
              />
            </div>
          </div>
        </section>

        <section className="card create-task-card">
          <header className="create-task-card-head">
            <h2>Additional Notes</h2>
            <span className="muted small-text">
              Optional internal handoff details
            </span>
          </header>
          <div className="field" style={{ marginBottom: 0 }}>
            <textarea
              className="textarea"
              style={{ minHeight: 92 }}
              placeholder={
                isEditorMode
                  ? 'Working notes, raw footage drive links, music/caption hand-off details...'
                  : 'Campaign goals, client notes, reference links, publishing schedule notes...'
              }
              value={form.notes}
              onChange={(e) =>
                setForm((f) => ({ ...f, notes: e.target.value }))
              }
            />
          </div>
        </section>

        <div className="create-task-footer">
          <Link to="/tasks" className="btn">
            Cancel
          </Link>
          <button
            type="button"
            className="btn"
            disabled={!!savingMode}
            onClick={() => submitTask('waiting')}
          >
            <Save size={14} />{' '}
            {savingMode === 'waiting' ? 'Saving Draft…' : 'Save as Draft'}
          </button>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={!!savingMode}
          >
            {savingMode === 'to_do' ? (
              <CheckCircle2 size={14} />
            ) : (
              <Send size={14} />
            )}
            {savingMode === 'to_do' ? 'Creating…' : 'Create & Assign Task'}
          </button>
        </div>
      </form>
    </main>
  );
}
