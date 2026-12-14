import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Search } from 'lucide-react';
import { formatDate } from '../../utils/format';

const CONTENT_BUCKETS = [
  { key: 'all', label: 'All Content', countKey: 'total' },
  { key: 'pendingApproval', label: 'Pending Approval', countKey: 'pendingApproval' },
  { key: 'inProduction', label: 'In Production', countKey: 'inProduction' },
  { key: 'approved', label: 'Approved', countKey: 'approved' },
  { key: 'scheduled', label: 'Scheduled', countKey: 'scheduled' },
  { key: 'published', label: 'Published', countKey: 'published' },
  { key: 'revisionRequested', label: 'Revision Requested', countKey: 'revisionRequested' },
  { key: 'cancelled', label: 'Cancelled', countKey: 'cancelled' },
];

export default function SmmContentOverview({ content = {} }) {
  const [bucket, setBucket] = useState('all');
  const [search, setSearch] = useState('');
  const counts = content?.counts || {};

  const items = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (content?.items || []).filter((item) => {
      if (bucket === 'pendingApproval' && item.approvalStatus !== 'pending' && item.status !== 'pending_approval') return false;
      if (bucket === 'inProduction' && !['idea', 'writing', 'in_design', 'in_production', 'editing'].includes(item.status)) return false;
      if (bucket === 'approved' && item.approvalStatus !== 'approved' && item.status !== 'approved') return false;
      if (bucket === 'scheduled' && item.publishingStatus !== 'scheduled' && item.status !== 'scheduled') return false;
      if (bucket === 'published' && item.publishingStatus !== 'published' && item.status !== 'published') return false;
      if (bucket === 'revisionRequested' && item.approvalStatus !== 'revision_required' && item.status !== 'revision_required') return false;
      if (bucket === 'cancelled' && item.status !== 'cancelled') return false;
      if (q) {
        const text = `${item.client?.name || ''} ${item.topic || ''} ${item.platform || ''} ${item.assignedTo?.name || ''}`.toLowerCase();
        if (!text.includes(q)) return false;
      }
      return true;
    });
  }, [content, bucket, search]);

  return (
    <div className="smm-content-overview">
      <div className="smm-subhead">
        <div>
          <h3>SMM Content Calendar &amp; Approval Pipeline</h3>
          <p className="muted">Live status across production, client approval, and publishing workflows.</p>
        </div>
        <div className="smm-subhead-tools">
          <Link to="/content/approvals" className="btn btn-sm">
            Approval Center <ArrowUpRight size={14} />
          </Link>
          <Link to="/content/master" className="btn btn-sm btn-primary">
            Master Content Calendar <ArrowUpRight size={14} />
          </Link>
        </div>
      </div>

      <div className="smm-bucket-row" role="tablist" aria-label="Content status buckets">
        {CONTENT_BUCKETS.map((b) => (
          <button
            type="button"
            key={b.key}
            role="tab"
            aria-selected={bucket === b.key}
            className={`smm-bucket-pill ${bucket === b.key ? 'active' : ''}`}
            onClick={() => setBucket(b.key)}
          >
            <span>{b.label}</span>
            <strong>{counts[b.countKey] ?? 0}</strong>
          </button>
        ))}
      </div>

      <div className="smm-inline-search">
        <label className="editor-search">
          <Search size={14} />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Filter by client, topic, platform, or employee..." />
        </label>
        <span className="muted small-text">{items.length} content items</span>
      </div>

      {!items.length ? (
        <div className="empty">No SMM content items found for this workflow state.</div>
      ) : (
        <div className="table-wrap smm-admin-table-wrap">
          <table className="table smm-admin-table">
            <thead>
              <tr>
                <th>Client</th>
                <th>Content Topic</th>
                <th>Platform</th>
                <th>Scheduled Date</th>
                <th>Workflow Status</th>
                <th>Approval</th>
                <th>Publishing</th>
                <th>SMM &amp; Designer</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td>
                    {item.client ? (
                      <Link to={`/clients/${item.client.id}`} className="link"><strong>{item.client.name}</strong></Link>
                    ) : <span className="muted">—</span>}
                  </td>
                  <td><strong>{item.topic || 'Untitled'}</strong></td>
                  <td>{item.platform || '—'}</td>
                  <td>{formatDate(item.contentDate || item.finalDeadline)}</td>
                  <td><span className="pill pill-info">{String(item.status || '').replaceAll('_', ' ')}</span></td>
                  <td><span className="pill pill-muted">{String(item.approvalStatus || '').replaceAll('_', ' ')}</span></td>
                  <td><span className={`pill pill-${item.publishingStatus === 'published' ? 'success' : 'muted'}`}>{String(item.publishingStatus || '').replaceAll('_', ' ')}</span></td>
                  <td>
                    <div className="small-text">
                      <div>SMM: {item.assignedTo?.name || 'Unassigned'}</div>
                      {item.designer?.name && <div className="muted">Designer: {item.designer.name}</div>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
