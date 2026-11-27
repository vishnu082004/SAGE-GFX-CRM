import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';

import activityApi from '../services/activityApi';
import useListQuery from '../hooks/useListQuery';
import { formatDateTime, safeAppPath } from '../utils/format';
import SearchInput from '../components/SearchInput';
import Pagination from '../components/Pagination';
import { Loading } from '../components/States';

const CATEGORY_TONE = {
  clients: 'blue',
  projects: 'blue',
  tasks: 'purple',
  content: 'amber',
  communications: 'green',
  employees: 'red',
  attendance: 'grey',
  other: 'grey',
};

const EMPTY = { search: '', category: '', action: '', userId: '', system: '', entityType: '', entityId: '', from: '', to: '' };

/**
 * Admin audit trail. Read-only by design: entries cannot be edited or removed —
 * not here, not through the API, and not in the database (triggers reject it).
 */
export default function ActivityLogs() {
  const [params] = useSearchParams();
  const { filters, setFilter, data, loading, error } = useListQuery(
    activityApi.list,
    { ...EMPTY, entityType: params.get('entityType') || '', entityId: params.get('entityId') || '' },
    { pageSize: 50 }
  );
  const [options, setOptions] = useState({ categories: [], actions: [], users: [], entityTypes: [] });

  useEffect(() => {
    activityApi.options().then(setOptions).catch(() => {});
  }, []);

  const logs = data?.logs || [];
  const actions = filters.category ? options.actions.filter((a) => a.category === filters.category) : options.actions;
  const hasFilters = Object.keys(EMPTY).some((k) => filters[k]);
  const who = filters.system ? 'system' : filters.userId;

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Activity Logs</h1>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
            <ShieldCheck size={14} /> Audit trail of important actions. Entries are permanent and cannot be edited or deleted.
          </p>
        </div>
      </div>

      {error && <div className="alert alert-error" role="alert">{error}</div>}

      <div className="toolbar">
        <SearchInput value={filters.search} onChange={(search) => setFilter({ search })} placeholder="Search descriptions…" width={240} />
        <select className="select" value={filters.category} onChange={(e) => setFilter({ category: e.target.value, action: '' })} aria-label="Filter by category">
          <option value="">All categories</option>
          {options.categories.map((c) => <option key={c} value={c}>{c[0].toUpperCase() + c.slice(1)}</option>)}
        </select>
        <select className="select" value={filters.action} onChange={(e) => setFilter({ action: e.target.value })} aria-label="Filter by action">
          <option value="">All actions</option>
          {actions.map((a) => <option key={a.action} value={a.action}>{a.label}</option>)}
        </select>
        <select
          className="select"
          value={who}
          onChange={(e) => setFilter(e.target.value === 'system' ? { system: 'true', userId: '' } : { userId: e.target.value, system: '' })}
          aria-label="Filter by user"
        >
          <option value="">All users</option>
          <option value="system">System (automatic)</option>
          {options.users.map((u) => <option key={u.id} value={u.id}>{u.name}{u.status !== 'active' ? ' (inactive)' : ''}</option>)}
        </select>
      </div>

      <div className="toolbar" style={{ alignItems: 'center' }}>
        <select className="select" value={filters.entityType} onChange={(e) => setFilter({ entityType: e.target.value, entityId: '' })} aria-label="Filter by entity type">
          <option value="">All record types</option>
          {options.entityTypes.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
        <label className="muted" style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
          From <input type="date" className="input" style={{ width: 'auto', minWidth: 0 }} value={filters.from} onChange={(e) => setFilter({ from: e.target.value })} />
        </label>
        <label className="muted" style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
          to <input type="date" className="input" style={{ width: 'auto', minWidth: 0 }} value={filters.to} onChange={(e) => setFilter({ to: e.target.value })} />
        </label>
        {filters.entityId && (
          <span className="pill pill-blue">
            {filters.entityType} #{filters.entityId}
          </span>
        )}
        {hasFilters && <button type="button" className="btn" onClick={() => setFilter(EMPTY)}>Clear filters</button>}
        {loading && <Loading />}
      </div>

      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>When</th>
              <th>User</th>
              <th>Action</th>
              <th>Description</th>
              <th>Record</th>
              <th>IP</th>
            </tr>
          </thead>
          <tbody>
            {data && logs.length === 0 && <tr><td colSpan={6} className="empty">No activity matches these filters.</td></tr>}
            {logs.map((l) => (
              <tr key={l.id}>
                <td style={{ whiteSpace: 'nowrap', fontSize: 13 }}>{formatDateTime(l.createdAt)}</td>
                <td>{l.user ? l.user.name : <span className="muted">System</span>}</td>
                <td>
                  <button
                    type="button"
                    className={`pill pill-${CATEGORY_TONE[l.category] || 'grey'} pill-button`}
                    onClick={() => setFilter({ action: l.action, category: '' })}
                    title="Show only this action"
                  >
                    {l.label}
                  </button>
                </td>
                <td style={{ maxWidth: 420, fontSize: 13 }}>{l.description || <span className="muted">—</span>}</td>
                <td style={{ whiteSpace: 'nowrap', fontSize: 13 }}>
                  {l.entityType ? (
                    <>
                      {safeAppPath(l.link) ? <Link to={safeAppPath(l.link)} className="link">{l.entityType}</Link> : l.entityType}
                      {l.entityId && (
                        <button
                          type="button"
                          className="link-button muted"
                          style={{ fontWeight: 400, marginLeft: 6 }}
                          onClick={() => setFilter({ entityType: l.entityType, entityId: String(l.entityId) })}
                          title="Show the full history of this record"
                        >
                          history
                        </button>
                      )}
                    </>
                  ) : <span className="muted">—</span>}
                </td>
                <td className="muted" style={{ fontSize: 12 }}>{l.ipAddress || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Pagination pagination={data?.pagination} onChange={(page) => setFilter({ page })} />
    </div>
  );
}
