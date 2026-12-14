import React from 'react';
import { Link } from 'react-router-dom';
import { CalendarClock } from 'lucide-react';

import { COMM_TYPE_PILL } from '../../constants/labels';
import { formatDate, formatDateTime } from '../../utils/format';
import Pill from '../Pill';

/*
 * Presentational views for communication history.
 *
 * HIDDEN ID RULE: `communication.content.id` is a Content Calendar (sheet) id.
 * It may be used in callbacks but must never be rendered — the content is shown
 * by its topic only, and never linked by id. Covered by frontend/tests/hiddenId.test.mjs.
 */

const when = (c) =>
  `${formatDate(c.commDate)}${c.commTime ? ` · ${c.commTime}` : ''}`;

export function CommunicationTable({ items, onOpen, showClient = true }) {
  return (
    <div className="communication-card-grid">
      {items.length === 0 && <p className="empty">No communications found.</p>}
      {items.map((c) => (
        <button
          type="button"
          key={c.id}
          className="card communication-card"
          onClick={() => onOpen(c)}
        >
          <div className="communication-card-top">
            <Pill map={COMM_TYPE_PILL} value={c.commType} />
            <span className="muted">{when(c)}</span>
          </div>
          <strong className="communication-card-subject">
            {c.subject || c.message || 'Communication'}
          </strong>
          <span className="communication-card-summary">
            {c.summary || c.message || c.notes || 'No summary recorded.'}
          </span>
          <span className="communication-card-footer">
            <span>
              {showClient
                ? c.client?.name || 'Client not specified'
                : c.project?.name || c.client?.name || 'Related record'}
            </span>
            <span>{c.project?.name || 'No project link'}</span>
            {c.content?.topic && <span>Content: {c.content.topic}</span>}
            <span>{c.addedBy?.name || '—'}</span>
            {c.followUpDate && (
              <span className={c.followUpDue ? 'overdue-text' : ''}>
                <CalendarClock size={12} /> {formatDate(c.followUpDate)}
              </span>
            )}
          </span>
        </button>
      ))}
    </div>
  );
}

export function CommunicationDetailView({ communication: c }) {
  return (
    <div className="stack" style={{ gap: 14 }}>
      <div
        style={{
          display: 'flex',
          gap: 10,
          alignItems: 'center',
          flexWrap: 'wrap',
        }}
      >
        <Pill map={COMM_TYPE_PILL} value={c.commType} />
        <strong>{when(c)}</strong>
        {c.followUpDue && <span className="pill pill-red">Follow-up due</span>}
      </div>

      <dl className="kv">
        <dt>Client</dt>
        <dd>
          <Link to={`/clients/${c.client.id}`} className="link">
            {c.client.name}
          </Link>
        </dd>
        <dt>Project</dt>
        <dd>
          {c.project ? (
            <Link to={`/projects/${c.project.id}`} className="link">
              {c.project.name}
            </Link>
          ) : (
            '—'
          )}
        </dd>
        <dt>Content</dt>
        <dd>
          {c.content
            ? `${c.content.topic}${c.content.platform ? ` (${c.content.platform})` : ''}`
            : '—'}
        </dd>
        <dt>Follow-up</dt>
        <dd>{formatDate(c.followUpDate)}</dd>
        <dt>Added by</dt>
        <dd>
          {c.addedBy?.name || '—'} · {formatDateTime(c.createdAt)}
        </dd>
        {c.updatedAt && c.updatedAt !== c.createdAt && (
          <>
            <dt>Last edited</dt>
            <dd>{formatDateTime(c.updatedAt)}</dd>
          </>
        )}
      </dl>

      <div>
        <h3 className="section-title">Message</h3>
        <p className="pre-wrap" style={{ margin: 0 }}>
          {c.message || <span className="muted">—</span>}
        </p>
      </div>
      <div>
        <h3 className="section-title">Notes</h3>
        <p className="pre-wrap" style={{ margin: 0 }}>
          {c.notes || <span className="muted">—</span>}
        </p>
      </div>
    </div>
  );
}

/** Compact list for detail pages (client, project, content). */
export function CommunicationTimeline({
  items,
  emptyText = 'No communications logged yet.',
}) {
  if (!items?.length)
    return (
      <p className="muted" style={{ margin: 0 }}>
        {emptyText}
      </p>
    );
  return (
    <ul className="list-plain timeline">
      {items.map((c) => (
        <li key={c.id}>
          <span>
            <Pill map={COMM_TYPE_PILL} value={c.commType} />{' '}
            {c.message || <em className="muted">No message</em>}
          </span>
          <span className="meta">
            {when(c)}
            {c.addedBy ? ` · ${c.addedBy.name}` : ''}
            {c.followUpDate ? ` · Follow up ${formatDate(c.followUpDate)}` : ''}
          </span>
        </li>
      ))}
    </ul>
  );
}
