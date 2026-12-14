import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

import tasksApi from '../services/tasksApi';
import { apiErrorMessage } from '../services/api';
import { TASK_STATUS, PRIORITY } from '../constants/labels';
import { formatDate, formatDateTime } from '../utils/format';
import { useNotice } from '../context/ToastContext';
import Pill from './Pill';
import Modal from './Modal';
import { Loading } from './States';

export default function TaskDetailDrawer({ taskId, onClose, onUpdated }) {
  const setNotice = useNotice();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setError('');
    return tasksApi
      .detail(taskId)
      .then(setData)
      .catch((err) =>
        setError(apiErrorMessage(err, 'Could not load task details'))
      );
  }, [taskId]);

  useEffect(() => {
    let active = true;
    tasksApi
      .detail(taskId)
      .then((result) => {
        if (active) setData(result);
      })
      .catch((err) => {
        if (active)
          setError(apiErrorMessage(err, 'Could not load task details'));
      });
    return () => {
      active = false;
    };
  }, [taskId]);

  async function changeStatus(nextStatus, labelText) {
    setBusy(true);
    setError('');
    try {
      await tasksApi.setStatus(taskId, nextStatus);
      setNotice(labelText);
      await load();
      if (onUpdated) onUpdated();
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not update task status'));
    } finally {
      setBusy(false);
    }
  }

  const can = data?.permissions || {};

  return (
    <Modal
      title={data?.task?.title || 'Task details'}
      onClose={onClose}
      className="task-detail-drawer"
      backdropClassName="task-detail-drawer-backdrop"
    >
      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}
      {!data && !error && <Loading block />}
      {data && (
        <>
          <div className="task-drawer-badges">
            <Pill map={TASK_STATUS} value={data.task.status} />
            <Pill map={PRIORITY} value={data.task.priority} />
          </div>
          <dl className="kv task-drawer-fields">
            <dt>Description</dt>
            <dd className="pre-wrap">{data.task.description || '—'}</dd>
            <dt>Assignee</dt>
            <dd>{data.task.assignee?.name || 'Unassigned'}</dd>
            <dt>Department</dt>
            <dd>{data.task.department?.name || '—'}</dd>
            <dt>Created by</dt>
            <dd>{data.task.createdBy?.name || '—'}</dd>
            <dt>Due date</dt>
            <dd>
              {formatDate(data.task.dueDate)}
              {data.task.dueTime ? ` · ${data.task.dueTime}` : ''}
            </dd>
            <dt>Client / project</dt>
            <dd>
              {[data.task.client?.name, data.task.project?.name]
                .filter(Boolean)
                .join(' · ') || '—'}
            </dd>
            {data.task.content && (
              <>
                <dt>Linked Content</dt>
                <dd>
                  {data.task.content.contentTopic || 'Content item'} ·{' '}
                  {data.task.content.status?.replaceAll('_', ' ')}
                </dd>
              </>
            )}
            {data.task.notes && (
              <>
                <dt>Notes</dt>
                <dd className="pre-wrap">{data.task.notes}</dd>
              </>
            )}
            <dt>Created</dt>
            <dd>{formatDateTime(data.task.createdAt)}</dd>
          </dl>
          {can.canChangeStatus && (
            <div
              style={{
                display: 'flex',
                gap: 8,
                flexWrap: 'wrap',
                marginBottom: 14,
              }}
            >
              {can.canReview && data.task.status !== 'completed' && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={busy}
                  onClick={() =>
                    changeStatus(
                      'completed',
                      'Task approved and marked completed.'
                    )
                  }
                >
                  Approve &amp; Complete
                </button>
              )}
              {can.canReview && data.task.status !== 'revision_required' && (
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busy}
                  onClick={() =>
                    changeStatus(
                      'revision_required',
                      'Revision requested from editor.'
                    )
                  }
                >
                  Request Revision
                </button>
              )}
              {!can.canReview &&
                data.task.status !== 'in_progress' &&
                data.task.status !== 'completed' && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={busy}
                    onClick={() =>
                      changeStatus('in_progress', 'Task moved to In Progress.')
                    }
                  >
                    Start Task
                  </button>
                )}
              {!can.canReview &&
                data.task.status !== 'pending_approval' &&
                data.task.status !== 'completed' && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={busy}
                    onClick={() =>
                      changeStatus(
                        'pending_approval',
                        'Submitted for SMM review.'
                      )
                    }
                  >
                    Send for Review
                  </button>
                )}
            </div>
          )}
          <section className="task-drawer-comments">
            <h3>
              Comments{' '}
              <span className="badge">{data.comments?.length || 0}</span>
            </h3>
            {data.comments?.length ? (
              <ul className="list-plain timeline">
                {data.comments.map((comment) => (
                  <li key={comment.id}>
                    <span className="pre-wrap">{comment.comment}</span>
                    <span className="meta">
                      {comment.user?.name || 'Team member'} ·{' '}
                      {formatDateTime(comment.createdAt)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">No comments yet.</p>
            )}
          </section>
          <Link
            to={`/tasks/${data.task.id}`}
            className="btn btn-primary task-drawer-full-link"
            onClick={onClose}
          >
            Open full task
          </Link>
        </>
      )}
    </Modal>
  );
}
