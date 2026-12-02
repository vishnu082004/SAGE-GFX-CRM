import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import contentApi from '../../services/contentApi';
import contentApprovalApi from '../../services/contentApprovalApi';

const ACTIVE_DEPARTMENTS = ['SEO', 'SMM', 'Web Development', 'Videography', 'Video Editing'];
const today = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

export default function ContentManagementOverview() {
  const [summary, setSummary] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    Promise.all([contentApi.list(), contentApprovalApi.list()]).then(async ([calendar, approvals]) => {
      let syncStatus = 'unavailable';
      try { syncStatus = (await contentApi.syncStatus()).status || 'connected'; }
      catch (syncError) { syncStatus = syncError?.response?.data?.code === 'SHEETS_UNAVAILABLE' ? 'not_configured' : 'unavailable'; }
      const items = calendar.items || [];
      const open = items.filter((item) => !['completed', 'published', 'cancelled'].includes(item.status));
      setSummary({
        total: items.length,
        published: items.filter((item) => item.status === 'published').length,
        pendingApproval: items.filter((item) => ['pending', 'pending_client_response', 'resubmitted'].includes(item.approvalStatus)).length,
        corrections: approvals.filter((item) => item.responseStatus === 'changes_requested').length,
        overdue: open.filter((item) => item.dueDate && item.dueDate < today()).length,
        syncStatus,
        departments: ACTIVE_DEPARTMENTS.map((department) => ({
          name: department,
          total: items.filter((item) => item.department === department).length,
          overdue: open.filter((item) => item.department === department && item.dueDate && item.dueDate < today()).length,
        })),
      });
    }).catch((loadError) => setError(loadError?.response?.data?.message || 'Content metrics are unavailable.'));
  }, []);

  return <section className="card mt-16 content-overview-card">
    <header className="card-head content-overview-head">
      <div className="content-overview-title">
        <h2>Content management</h2>
        <p>Five-team production and client approval status.</p>
      </div>
      <nav className="page-header-actions" aria-label="Content management links">
        <Link className="btn btn-sm" to="/content/master">Master calendar</Link>
        <Link className="btn btn-sm" to="/content/workspaces">Department workspaces</Link>
        <Link className="btn btn-sm" to="/content/approvals">Approvals &amp; revisions</Link>
      </nav>
    </header>
    <div className="card-body content-overview-body">
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {!summary && !error && <p className="muted content-overview-loading">Loading content metrics…</p>}
      {summary && <>
        <div className="kpi-grid content-kpi-grid">
          <Kpi label="Total content" value={summary.total} />
          <Kpi label="Client approval pending" value={summary.pendingApproval} />
          <Kpi label="Client corrections" value={summary.corrections} />
          <Kpi label="Overdue content" value={summary.overdue} />
          <Kpi label="Published" value={summary.published} />
          <Kpi label="Google Sheets" value={summary.syncStatus === 'connected' ? 'Connected' : summary.syncStatus === 'not_configured' ? 'Not configured' : 'Unavailable'} />
        </div>
        <div className="table-wrap content-overview-table">
          <table className="table">
            <thead><tr><th>Department</th><th>Content items</th><th>Overdue</th></tr></thead>
            <tbody>{summary.departments.map((d) => <tr key={d.name}><td>{d.name}</td><td>{d.total}</td><td>{d.overdue}</td></tr>)}</tbody>
          </table>
        </div>
      </>}
    </div>
  </section>;
}

function Kpi({ label, value }) {
  return <div className="kpi-card"><span className="kpi-label">{label}</span><strong className="kpi-value">{value}</strong></div>;
}
