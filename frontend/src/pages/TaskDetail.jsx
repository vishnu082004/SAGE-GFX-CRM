import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Pencil, Trash2, Send } from 'lucide-react';

import tasksApi from '../services/tasksApi';
import usersApi from '../services/usersApi';
import { apiErrorMessage } from '../services/api';
import { TASK_STATUS, PRIORITY, optionsOf } from '../constants/labels';
import { formatDate, formatDateTime, toTimeInput } from '../utils/format';
import Pill from '../components/Pill';
import Card from '../components/Card';
import ConfirmDialog from '../components/ConfirmDialog';
import TaskForm from '../components/TaskForm';
import { useNotice } from '../context/ToastContext';
import { Loading } from '../components/States';

const FIELD_LABELS = {
  created: 'Created',
  title: 'Title',
  description: 'Description',
  notes: 'Notes',
  status: 'Status',
  priority: 'Priority',
  startDate: 'Start date',
  dueDate: 'Due date',
  dueTime: 'Due time',
  taskCode: 'Task code',
  assignee: 'Assignee',
  project: 'Project',
  client: 'Client',
  department: 'Department',
};

/** Readable value for a history row: enum values get their display label. */
function historyValue(field, value) {
  if (value === null || value === undefined || value === '') return '—';
  if (field === 'status') return TASK_STATUS[value]?.label ?? value;
  if (field === 'priority') return PRIORITY[value]?.label ?? value;
  if (field === 'startDate' || field === 'dueDate') return formatDate(value);
  return value;
}

export default function TaskDetail() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  // Success messages show as toasts.
  const setNotice = useNotice();
  const [users, setUsers] = useState([]);
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const [busy, setBusy] = useState(false);

  const [notesDraft, setNotesDraft] = useState('');
  const [comment, setComment] = useState('');

  const load = useCallback(async () => {
    setError(null);
    try {
      const d = await tasksApi.detail(id);
      setData(d);
      setNotesDraft(d.task.notes || '');
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not load this task'));
    }
  }, [id]);

  useEffect(() => {
    setData(null);
    load();
  }, [load]);

  const canAssign = data?.permissions?.canAssign;
  useEffect(() => {
    if (canAssign)
      usersApi
        .options()
        .then(setUsers)
        .catch(() => {});
  }, [canAssign]);

  if (error && !data) {
    return (
      <div>
        <div className="breadcrumb">
          <Link to="/tasks">← Tasks</Link>
        </div>
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      </div>
    );
  }
  if (!data) return <Loading block />;

  const { task, comments, history, permissions: can } = data;

  /** Runs a mutation, shows its outcome, and refreshes (history changes too). */
  async function run(action, success) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await action();
      setNotice(success);
      await load();
    } catch (err) {
      setError(apiErrorMessage(err, 'The change was not saved'));
      await load();
    } finally {
      setBusy(false);
    }
  }

  function onAssigneeChange(value) {
    const next = value ? Number(value) : null;
    const nextUser = users.find((u) => u.id === next);
    // Reassigning takes the work away from someone, so it is confirmed; a first
    // assignment is not.
    if (task.assignee) {
      setConfirm({
        type: 'assign',
        assigneeId: next,
        message: next
          ? `Reassign "${task.title}" from ${task.assignee.name} to ${nextUser?.name}?`
          : `Unassign ${task.assignee.name} from "${task.title}"?`,
      });
    } else {
      run(
        () => tasksApi.assign(task.id, next),
        `Assigned to ${nextUser?.name}.`
      );
    }
  }

  return (
    <div>
      <div className="breadcrumb">
        <Link to="/tasks">Tasks</Link>
        {task.project && (
          <>
            {' '}
            /{' '}
            <Link to={`/projects/${task.project.id}`}>{task.project.name}</Link>
          </>
        )}
      </div>

      <div className="page-head">
        <div>
          <h1
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              flexWrap: 'wrap',
            }}
          >
            {task.title}
            <Pill map={TASK_STATUS} value={task.status} />
            <Pill map={PRIORITY} value={task.priority} />
          </h1>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 14 }}>
            {task.taskCode}
            {task.createdBy
              ? ` · Created by ${task.createdBy.name}`
              : ''} · {formatDateTime(task.createdAt)}
          </p>
        </div>
        {(can.canEdit || can.canDelete) && (
          <div style={{ display: 'flex', gap: 8 }}>
            {can.canEdit && (
              <button
                type="button"
                className="btn"
                onClick={() => setEditing(true)}
              >
                <Pencil size={14} /> Edit
              </button>
            )}
            {can.canDelete && (
              <button
                type="button"
                className="btn"
                onClick={() => setConfirm({ type: 'delete' })}
                aria-label="Delete task"
              >
                <Trash2 size={14} />
              </button>
            )}
          </div>
        )}
      </div>
      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}

      <Card title="Update">
        <div className="inline-controls">
          <div className="field">
            <label htmlFor="td-status">Status</label>
            {can.canChangeStatus ? (
              <select
                id="td-status"
                className="select"
                value={task.status}
                disabled={busy}
                onChange={(e) =>
                  run(
                    () => tasksApi.setStatus(task.id, e.target.value),
                    `Status changed to ${TASK_STATUS[e.target.value].label}.`
                  )
                }
              >
                {optionsOf(TASK_STATUS)
                  .filter(
                    (o) =>
                      can.allowedStatuses?.includes(o.value) ||
                      o.value === task.status
                  )
                  .map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
              </select>
            ) : (
              <div
                className="input"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  background: 'transparent',
                }}
              >
                <Pill map={TASK_STATUS} value={task.status} />
              </div>
            )}
          </div>

          <div className="field">
            <label htmlFor="td-priority">Priority</label>
            <select
              id="td-priority"
              className="select"
              value={task.priority}
              disabled={!can.canChangePriority || busy}
              onChange={(e) =>
                run(
                  () => tasksApi.setPriority(task.id, e.target.value),
                  `Priority changed to ${PRIORITY[e.target.value].label}.`
                )
              }
            >
              {optionsOf(PRIORITY).map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="td-assignee">Assignee</label>
            {can.canAssign ? (
              <select
                id="td-assignee"
                className="select"
                value={task.assignee?.id ?? ''}
                disabled={busy}
                onChange={(e) => onAssigneeChange(e.target.value)}
              >
                <option value="">— Unassigned —</option>
                {task.assignee &&
                  !users.some((u) => u.id === task.assignee.id) && (
                    <option value={task.assignee.id}>
                      {task.assignee.name}
                    </option>
                  )}
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            ) : (
              <div className="input" style={{ background: 'transparent' }}>
                {task.assignee?.name || 'Unassigned'}
              </div>
            )}
          </div>
        </div>
        {!can.canChangeStatus && (
          <p className="muted" style={{ margin: '10px 0 0', fontSize: 13 }}>
            {can.canEdit
              ? 'Status is read-only for Admins. The assigned employee updates it during execution.'
              : task.status === 'cancelled' && task.assignee
                ? 'This task was cancelled. Only an admin can reopen it.'
                : 'Only the assigned employee can update task status. You can still comment below.'}
          </p>
        )}
      </Card>

      <div className="detail-grid" style={{ marginTop: 16 }}>
        <div className="stack">
          <Card title="Description">
            <p className="pre-wrap" style={{ margin: 0 }}>
              {task.description || (
                <span className="muted">No description.</span>
              )}
            </p>
          </Card>

          <Card
            title="Notes"
            action={
              can.canEditNotes &&
              notesDraft !== (task.notes || '') && (
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  disabled={busy}
                  onClick={() =>
                    run(
                      () => tasksApi.update(task.id, { notes: notesDraft }),
                      'Notes saved.'
                    )
                  }
                >
                  Save notes
                </button>
              )
            }
          >
            {can.canEditNotes ? (
              <textarea
                className="textarea"
                value={notesDraft}
                onChange={(e) => setNotesDraft(e.target.value)}
                placeholder="Working notes, links, hand-off details…"
                aria-label="Task notes"
              />
            ) : (
              <p className="pre-wrap" style={{ margin: 0 }}>
                {task.notes || <span className="muted">No notes.</span>}
              </p>
            )}
          </Card>

          <Card title={`Comments (${comments.length})`}>
            {comments.length === 0 ? (
              <p className="muted" style={{ marginTop: 0 }}>
                No comments yet.
              </p>
            ) : (
              <ul className="list-plain timeline" style={{ marginBottom: 14 }}>
                {comments.map((c) => (
                  <li key={c.id}>
                    <span className="meta">
                      <strong style={{ color: 'var(--color-text)' }}>
                        {c.user?.name || 'Former user'}
                      </strong>{' '}
                      · {formatDateTime(c.createdAt)}
                    </span>
                    <span className="pre-wrap">{c.comment}</span>
                  </li>
                ))}
              </ul>
            )}
            {can.canComment && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!comment.trim()) return;
                  run(async () => {
                    await tasksApi.addComment(task.id, comment.trim());
                    setComment('');
                  }, 'Comment added.');
                }}
              >
                <textarea
                  className="textarea"
                  style={{ minHeight: 70 }}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="Write a comment…"
                  aria-label="New comment"
                />
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'flex-end',
                    marginTop: 8,
                  }}
                >
                  <button
                    type="submit"
                    className="btn btn-primary btn-sm"
                    disabled={busy || !comment.trim()}
                  >
                    <Send size={13} /> Comment
                  </button>
                </div>
              </form>
            )}
          </Card>
        </div>

        <div className="stack">
          <Card title="Details">
            <dl className="kv">
              <dt>Client</dt>
              <dd>
                {task.client ? (
                  <Link to={`/clients/${task.client.id}`} className="link">
                    {task.client.name}
                  </Link>
                ) : (
                  '—'
                )}
              </dd>
              <dt>Project</dt>
              <dd>
                {task.project ? (
                  <Link to={`/projects/${task.project.id}`} className="link">
                    {task.project.name}
                  </Link>
                ) : (
                  '—'
                )}
              </dd>
              <dt>Department</dt>
              <dd>{task.department?.name || '—'}</dd>
              <dt>Start</dt>
              <dd>{formatDate(task.startDate)}</dd>
              <dt>Deadline</dt>
              <dd className={task.isOverdue ? 'overdue-text' : ''}>
                {formatDate(task.dueDate)}
                {task.dueTime ? ` at ${toTimeInput(task.dueTime)}` : ''}
                {task.isOverdue && <div style={{ fontSize: 12 }}>Overdue</div>}
              </dd>
              {task.completedAt && (
                <>
                  <dt>Completed</dt>
                  <dd>{formatDateTime(task.completedAt)}</dd>
                </>
              )}
              {task.parentTask && (
                <>
                  <dt>Parent task</dt>
                  <dd>
                    <Link to={`/tasks/${task.parentTask.id}`} className="link">
                      {task.parentTask.title}
                    </Link>
                  </dd>
                </>
              )}
              {task.content && (
                <>
                  <dt>Content</dt>
                  <dd>{task.content.contentTopic || 'Linked content item'}</dd>
                </>
              )}
            </dl>
            {task.subtasks?.length > 0 && (
              <>
                <h3 style={{ fontSize: 13, margin: '14px 0 6px' }}>Subtasks</h3>
                <ul className="list-plain">
                  {task.subtasks.map((s) => (
                    <li key={s.id}>
                      <Link
                        to={`/tasks/${s.id}`}
                        className="link"
                        style={{ fontWeight: 400 }}
                      >
                        {s.title}
                      </Link>{' '}
                      <Pill map={TASK_STATUS} value={s.status} />
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Card>

          <Card title="History">
            {history.length === 0 ? (
              <p className="muted" style={{ margin: 0 }}>
                No changes recorded.
              </p>
            ) : (
              <ul className="list-plain timeline">
                {history.map((h) => (
                  <li key={h.id}>
                    {h.fieldName === 'created' ? (
                      <span>{h.newValue}</span>
                    ) : ['description', 'notes'].includes(h.fieldName) ? (
                      <span>{FIELD_LABELS[h.fieldName]} updated</span>
                    ) : (
                      <span>
                        <strong>
                          {FIELD_LABELS[h.fieldName] || h.fieldName}
                        </strong>
                        : {historyValue(h.fieldName, h.oldValue)} →{' '}
                        {historyValue(h.fieldName, h.newValue)}
                      </span>
                    )}
                    <span className="meta">
                      {h.changedBy?.name || 'System'} ·{' '}
                      {formatDateTime(h.changedAt)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>

      {editing && (
        <TaskForm
          task={task}
          onClose={() => setEditing(false)}
          onSaved={(_, message) => {
            setEditing(false);
            setNotice(message);
            load();
          }}
        />
      )}

      {confirm?.type === 'assign' && (
        <ConfirmDialog
          title={confirm.assigneeId ? 'Reassign task' : 'Unassign task'}
          confirmLabel={confirm.assigneeId ? 'Reassign' : 'Unassign'}
          message={confirm.message}
          onConfirm={async () => {
            try {
              await tasksApi.assign(task.id, confirm.assigneeId);
              setNotice(
                confirm.assigneeId ? 'Task reassigned.' : 'Task unassigned.'
              );
              await load();
            } catch (e) {
              throw new Error(
                apiErrorMessage(e, 'Could not change the assignee')
              );
            }
          }}
          onClose={() => setConfirm(null)}
        />
      )}

      {confirm?.type === 'delete' && (
        <ConfirmDialog
          title="Delete task"
          danger
          confirmLabel="Delete permanently"
          message={`Delete "${task.title}"? Its ${comments.length} comment(s) and full history are deleted with it. This cannot be undone.`}
          onConfirm={async () => {
            try {
              await tasksApi.remove(task.id);
              navigate(
                task.project ? `/projects/${task.project.id}` : '/tasks',
                { replace: true }
              );
            } catch (e) {
              throw new Error(apiErrorMessage(e, 'Could not delete the task'));
            }
          }}
          onClose={() => setConfirm(null)}
        />
      )}
    </div>
  );
}
