import React from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, RotateCcw } from 'lucide-react';

import { CONTENT_STAGE, CLIENT_APPROVAL } from '../../constants/labels';
import { formatDate, formatDateTime, safeHttpUrl } from '../../utils/format';
import Pill from '../Pill';
import { CommunicationTimeline } from '../communications/CommunicationViews';
import { departmentClass } from '../../constants/contentDepartments';

/*
 * Presentational views for the Content Calendar.
 *
 * HIDDEN ID RULE: every item has an `id` (the Google Sheet row ID). These
 * components may use it as a React `key` (never written to the DOM) and pass
 * the whole item to callbacks — but must never render it as text, an
 * attribute, a data-* value, or part of a link. `frontend/tests/hiddenId.test.mjs`
 * renders them with a sentinel ID and fails if it appears in the markup.
 */

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function DepartmentLabel({ department }) {
  return (
    <span className={`department-tag ${departmentClass(department)}`}>
      {department || 'Unassigned'}
    </span>
  );
}

/** Month grid (Monday-first). Items without a date are not shown here. */
export function ContentCalendarGrid({ month, items, onOpen }) {
  const [y, m] = month.split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const leading = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
  const today = new Date();
  const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

  const byDay = new Map();
  items.forEach((item) => {
    if (!item.contentDate) return;
    const list = byDay.get(item.contentDate) || [];
    list.push(item);
    byDay.set(item.contentDate, list);
  });

  const cells = [];
  for (let i = 0; i < leading; i += 1) cells.push(null);
  for (let d = 1; d <= daysInMonth; d += 1)
    cells.push(`${month}-${String(d).padStart(2, '0')}`);

  return (
    <div className="cal-wrap">
      <div className="cal-grid" role="grid" aria-label="Content calendar">
        {WEEKDAYS.map((w) => (
          <div key={w} className="cal-head" role="columnheader">
            {w}
          </div>
        ))}
        {cells.map((key, i) =>
          key === null ? (
            <div
              key={`blank-${i}`}
              className="cal-cell cal-blank"
              aria-hidden="true"
            />
          ) : (
            <div
              key={key}
              className={`cal-cell${key === todayKey ? ' cal-today' : ''}`}
              role="gridcell"
            >
              <div className="cal-date">{Number(key.slice(8))}</div>
              {(byDay.get(key) || []).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`cal-item tone-${CONTENT_STAGE[item.status]?.tone || 'grey'}`}
                  onClick={() => onOpen(item)}
                  title={`${item.topic} — ${CONTENT_STAGE[item.status]?.label}`}
                >
                  <DepartmentLabel department={item.department} />
                  <span className="cal-item-platform">{item.platform}</span>
                  <span className="cal-item-topic">{item.topic}</span>
                </button>
              ))}
            </div>
          )
        )}
      </div>
    </div>
  );
}

export function ContentTable({ items, onOpen }) {
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>Date</th>
            <th>Content</th>
            <th>Department</th>
            <th>Client</th>
            <th>Stage</th>
            <th>Client approval</th>
            <th>Designer</th>
            <th>Final deadline</th>
          </tr>
        </thead>
        <tbody>
          {items.length === 0 && (
            <tr>
              <td colSpan={8} className="empty">
                No content matches.
              </td>
            </tr>
          )}
          {items.map((item) => (
            <tr
              key={item.id}
              className="clickable-row"
              onClick={() => onOpen(item)}
            >
              <td style={{ whiteSpace: 'nowrap' }}>
                {formatDate(item.contentDate)}
              </td>
              <td>
                <button
                  type="button"
                  className="link-button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpen(item);
                  }}
                >
                  {item.topic}
                </button>
                <div className="muted" style={{ fontSize: 12 }}>
                  {[item.platform, item.contentType]
                    .filter(Boolean)
                    .join(' · ')}
                  {item.revisionCount > 0 &&
                    ` · ${item.revisionCount} revision${item.revisionCount === 1 ? '' : 's'}`}
                </div>
              </td>
              <td>
                <DepartmentLabel department={item.department} />
              </td>
              <td>{item.client?.name || <span className="muted">—</span>}</td>
              <td>
                <Pill map={CONTENT_STAGE} value={item.status} />
              </td>
              <td>
                <Pill map={CLIENT_APPROVAL} value={item.approvalStatus} />
              </td>
              <td>{item.designer?.name || <span className="muted">—</span>}</td>
              <td className="muted" style={{ whiteSpace: 'nowrap' }}>
                {formatDate(item.finalDeadline)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The main path. Loop-back stages sit on the step they return to. */
const STEPS = [
  {
    key: 'planning',
    label: 'Planning',
    includes: ['planning', 'plan_changes_requested'],
  },
  { key: 'plan_review', label: 'Client review', includes: ['plan_review'] },
  { key: 'plan_approved', label: 'Plan approved', includes: ['plan_approved'] },
  {
    key: 'in_production',
    label: 'Production',
    includes: ['in_production', 'revision_requested'],
  },
  { key: 'smm_review', label: 'SMM review', includes: ['smm_review'] },
  { key: 'final_review', label: 'Client review', includes: ['final_review'] },
  { key: 'approved', label: 'Approved', includes: ['approved'] },
  { key: 'published', label: 'Published', includes: ['published'] },
];

export function WorkflowStepper({ status }) {
  if (status === 'cancelled') {
    return (
      <div className="alert alert-error" style={{ marginBottom: 0 }}>
        This content was cancelled.
      </div>
    );
  }
  const current = STEPS.findIndex((s) => s.includes.includes(status));
  const loopedBack =
    status === 'plan_changes_requested' || status === 'revision_requested';

  return (
    <ol className="stepper" aria-label="Workflow progress">
      {STEPS.map((step, i) => {
        const state = i < current ? 'done' : i === current ? 'current' : 'todo';
        return (
          <li
            key={step.key}
            className={`step step-${state}`}
            aria-current={state === 'current' ? 'step' : undefined}
          >
            <span className="step-dot" aria-hidden="true">
              {state === 'current' && loopedBack ? (
                <RotateCcw size={11} />
              ) : (
                i + 1
              )}
            </span>
            <span className="step-label">{step.label}</span>
          </li>
        );
      })}
    </ol>
  );
}

const HISTORY_LABELS = {
  created: 'Created',
  status: 'Stage',
  approval_status: 'Client approval',
  client_feedback: 'Client feedback',
  smm_review: 'SMM review',
  production_submitted: 'Production submitted',
  revision_count: 'Revisions',
  designer: 'Designer',
  design_deadline: 'Design deadline',
  final_deadline: 'Final deadline',
  published_date: 'Published',
  post_link: 'Post link',
  cancelled: 'Cancelled',
  note: 'Note',
  content_date: 'Content date',
  content_type: 'Content type',
  smm_owner: 'SMM owner',
};

/**
 * Link to a task. Task ids are ordinary CRM record ids (the task pages already
 * use them in URLs) — this is not the hidden sheet ID.
 */
function TaskRef({ task }) {
  return (
    <>
      <Link to={`/tasks/${task.id}`} className="link">
        {task.taskCode}
      </Link>
      {' · '}
      {task.status.replace(/_/g, ' ')}
      {task.assignee ? ` · ${task.assignee.name}` : ''}
      {task.dueDate ? ` · due ${formatDate(task.dueDate)}` : ''}
      {task.priority ? ` · ${task.priority}` : ''}
    </>
  );
}

const TEXT_ENTRIES = [
  'created',
  'client_feedback',
  'smm_review',
  'production_submitted',
  'cancelled',
  'note',
];

/** Item details, revision history and content history (no actions). */
export function ContentDetailView({ detail }) {
  const { item, history, revisions } = detail;

  return (
    <div className="stack" style={{ gap: 14 }}>
      <WorkflowStepper status={item.status} />

      {item.clientFeedback &&
        ['plan_changes_requested', 'revision_requested'].includes(
          item.status
        ) && (
          <div className="alert alert-warning" role="status">
            <AlertTriangle size={14} style={{ verticalAlign: -2 }} />{' '}
            <strong>Client feedback:</strong> {item.clientFeedback}
          </div>
        )}

      <dl className="kv">
        <dt>Client</dt>
        <dd>{item.client?.name || '—'}</dd>
        <dt>Date</dt>
        <dd>{formatDate(item.contentDate)}</dd>
        <dt>Platform</dt>
        <dd>
          {item.platform || '—'}
          {item.contentType ? ` · ${item.contentType}` : ''}
        </dd>
        <dt>Department</dt>
        <dd>
          <DepartmentLabel department={item.department} />
        </dd>
        <dt>Stage</dt>
        <dd>
          <Pill map={CONTENT_STAGE} value={item.status} />
        </dd>
        <dt>Client approval</dt>
        <dd>
          <Pill map={CLIENT_APPROVAL} value={item.approvalStatus} />
        </dd>
        <dt>SMM owner</dt>
        <dd>{item.smmOwner?.name || '—'}</dd>
        <dt>Production</dt>
        <dd>{item.designer?.name || '—'}</dd>
        <dt>Final deadline</dt>
        <dd>{formatDate(item.finalDeadline)}</dd>
        <dt>Production deadline</dt>
        <dd>
          {formatDate(item.designDeadline)}
          {item.designDeadline && (
            <span className="muted" style={{ fontSize: 12 }}>
              {' '}
              (final − 2 days)
            </span>
          )}
        </dd>
        {item.parentTask && (
          <>
            <dt>Content task</dt>
            <dd>
              <TaskRef task={item.parentTask} />
            </dd>
          </>
        )}
        {item.productionTask && (
          <>
            <dt>Production task</dt>
            <dd>
              <TaskRef task={item.productionTask} />
            </dd>
          </>
        )}
        {item.publishedDate && (
          <>
            <dt>Published</dt>
            <dd>{formatDate(item.publishedDate)}</dd>
          </>
        )}
        {item.postLink && (
          <>
            <dt>Post link</dt>
            <dd>
              {safeHttpUrl(item.postLink) ? (
                <a
                  href={safeHttpUrl(item.postLink)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="link"
                >
                  {item.postLink}
                </a>
              ) : (
                <span className="pre-wrap">{item.postLink}</span>
              )}
            </dd>
          </>
        )}
      </dl>

      <div>
        <h3 className="section-title">Caption</h3>
        <p className="pre-wrap" style={{ margin: 0 }}>
          {item.caption || <span className="muted">No caption yet.</span>}
        </p>
      </div>
      {item.notes && (
        <div>
          <h3 className="section-title">Notes</h3>
          <p className="pre-wrap muted" style={{ margin: 0 }}>
            {item.notes}
          </p>
        </div>
      )}

      <div>
        <h3 className="section-title">
          Communications ({detail.communications?.length || 0})
        </h3>
        <CommunicationTimeline
          items={detail.communications || []}
          emptyText="No client communication logged for this content."
        />
      </div>

      <div>
        <h3 className="section-title">Revision history ({revisions.length})</h3>
        {revisions.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>
            No revisions requested.
          </p>
        ) : (
          <ul className="list-plain timeline">
            {revisions.map((r) => (
              <li key={`${r.kind}-${r.revisionNumber}`}>
                <span>
                  <strong>Revision {r.revisionNumber}</strong>{' '}
                  <span className="muted">
                    ({r.kind === 'plan' ? 'content plan' : 'final creative'})
                  </span>{' '}
                  <span
                    className={`pill ${r.status === 'completed' ? 'pill-green' : 'pill-amber'}`}
                  >
                    {r.status === 'completed' ? 'Done' : 'Open'}
                  </span>
                </span>
                <span className="pre-wrap">{r.feedback}</span>
                <span className="meta">
                  Recorded by {r.submittedBy?.name || '—'} ·{' '}
                  {formatDateTime(r.createdAt)}
                  {r.assignedTo ? ` · for ${r.assignedTo.name}` : ''}
                  {r.completionDate
                    ? ` · done ${formatDateTime(r.completionDate)}`
                    : ''}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div>
        <h3 className="section-title">Content history</h3>
        <ul className="list-plain timeline">
          {history.map((h) => (
            <li key={`${h.changedAt}-${h.fieldName}-${h.newValue}`}>
              {TEXT_ENTRIES.includes(h.fieldName) ? (
                <span>
                  <strong>{HISTORY_LABELS[h.fieldName]}:</strong> {h.newValue}
                </span>
              ) : (
                <span>
                  <strong>{HISTORY_LABELS[h.fieldName] || h.fieldName}</strong>:{' '}
                  {h.oldValue ?? '—'} → {h.newValue ?? '—'}
                </span>
              )}
              <span className="meta">
                {h.changedBy?.name || 'Google Sheets'} ·{' '}
                {formatDateTime(h.changedAt)}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
