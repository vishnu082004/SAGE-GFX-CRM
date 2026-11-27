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

const when = (c) => `${formatDate(c.commDate)}${c.commTime ? ` · ${c.commTime}` : ''}`;

export function CommunicationTable({ items, onOpen, showClient = true }) {
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>When</th>
            <th>Type</th>
            {showClient && <th>Client</th>}
            <th>Message</th>
            <th>Linked to</th>
            <th>Added by</th>
            <th>Follow-up</th>
          </tr>
        </thead>
        <tbody>
          {items.length === 0 && (
            <tr><td colSpan={showClient ? 7 : 6} className="empty">No communications found.</td></tr>
          )}
          {items.map((c) => (
            <tr key={c.id} className="clickable-row" onClick={() => onOpen(c)}>
              <td style={{ whiteSpace: 'nowrap' }}>{when(c)}</td>
              <td><Pill map={COMM_TYPE_PILL} value={c.commType} /></td>
              {showClient && <td>{c.client.name}</td>}
              <td style={{ maxWidth: 320 }}>
                <button type="button" className="link-button clamp-2" onClick={(e) => { e.stopPropagation(); onOpen(c); }}>
                  {c.message || c.notes || '—'}
                </button>
              </td>
              <td className="muted" style={{ fontSize: 13 }}>
                {[c.project?.name, c.content?.topic].filter(Boolean).join(' · ') || '—'}
              </td>
              <td className="muted">{c.addedBy?.name || '—'}</td>
              <td style={{ whiteSpace: 'nowrap' }}>
                {c.followUpDate ? (
                  <span className={c.followUpDue ? 'overdue-text' : ''}>
                    <CalendarClock size={12} style={{ verticalAlign: -1 }} /> {formatDate(c.followUpDate)}
                  </span>
                ) : <span className="muted">—</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function CommunicationDetailView({ communication: c }) {
  return (
    <div className="stack" style={{ gap: 14 }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <Pill map={COMM_TYPE_PILL} value={c.commType} />
        <strong>{when(c)}</strong>
        {c.followUpDue && <span className="pill pill-red">Follow-up due</span>}
      </div>

      <dl className="kv">
        <dt>Client</dt>
        <dd><Link to={`/clients/${c.client.id}`} className="link">{c.client.name}</Link></dd>
        <dt>Project</dt>
        <dd>{c.project ? <Link to={`/projects/${c.project.id}`} className="link">{c.project.name}</Link> : '—'}</dd>
        <dt>Content</dt>
        <dd>{c.content ? `${c.content.topic}${c.content.platform ? ` (${c.content.platform})` : ''}` : '—'}</dd>
        <dt>Follow-up</dt><dd>{formatDate(c.followUpDate)}</dd>
        <dt>Added by</dt><dd>{c.addedBy?.name || '—'} · {formatDateTime(c.createdAt)}</dd>
        {c.updatedAt && c.updatedAt !== c.createdAt && (<><dt>Last edited</dt><dd>{formatDateTime(c.updatedAt)}</dd></>)}
      </dl>

      <div>
        <h3 className="section-title">Message</h3>
        <p className="pre-wrap" style={{ margin: 0 }}>{c.message || <span className="muted">—</span>}</p>
      </div>
      <div>
        <h3 className="section-title">Notes</h3>
        <p className="pre-wrap" style={{ margin: 0 }}>{c.notes || <span className="muted">—</span>}</p>
      </div>
    </div>
  );
}

/** Compact list for detail pages (client, project, content). */
export function CommunicationTimeline({ items, emptyText = 'No communications logged yet.' }) {
  if (!items?.length) return <p className="muted" style={{ margin: 0 }}>{emptyText}</p>;
  return (
    <ul className="list-plain timeline">
      {items.map((c) => (
        <li key={c.id}>
          <span>
            <Pill map={COMM_TYPE_PILL} value={c.commType} /> {c.message || <em className="muted">No message</em>}
          </span>
          <span className="meta">
            {when(c)}{c.addedBy ? ` · ${c.addedBy.name}` : ''}
            {c.followUpDate ? ` · Follow up ${formatDate(c.followUpDate)}` : ''}
          </span>
        </li>
      ))}
    </ul>
  );
}
