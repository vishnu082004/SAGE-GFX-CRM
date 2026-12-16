import React from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import activityApi from '../services/activityApi';
import useListQuery from '../hooks/useListQuery';
import { formatDateTime, safeAppPath } from '../utils/format';
import SearchInput from '../components/SearchInput';
import Pagination from '../components/Pagination';
import { Loading } from '../components/States';

const EMPTY = {
  search: '',
  category: '',
  action: '',
  userId: '',
  system: '',
  entityType: '',
  entityId: '',
  from: '',
  to: '',
};

/** Read-only audit trail. All records and values are supplied by the server. */
export default function ActivityLogs() {
  const [params] = useSearchParams();
  const { filters, setFilter, data, loading, error  } = useListQuery(
    activityApi.list,
    {
      ...EMPTY,
      entityType: params.get('entityType') || '',
      entityId: params.get('entityId') || '',
    },
    { pageSize: 50 }
  );
  const logs = data?.logs || [];
  return (
    <div className="reference-activity-page">
      <div className="page-head">
        <div>
          <h1>Activity Logs</h1>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 14 }}>
            Append-only audit trail visible exclusively to Admin
          </p>
        </div>
      </div>
      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}
      <div className="toolbar reference-activity-toolbar">
        <SearchInput
          value={filters.search}
          onChange={(search) => setFilter({ search })}
          placeholder="Filter audit logs…"
          width={400}
        />
        {loading && <Loading />}
      </div>
      <div className="table-wrap reference-activity-table-wrap">
        <table className="table reference-activity-table">
          <thead>
            <tr>
              <th>User</th>
              <th>Action</th>
              <th>Module</th>
              <th>Record</th>
              <th>Timestamp</th>
            </tr>
          </thead>
          <tbody>
            {data && logs.length === 0 && (
              <tr>
                <td colSpan={5} className="empty">
                  No activity matches this filter.
                </td>
              </tr>
            )}
            {logs.map((log) => (
              <tr key={log.id}>
                <td>
                  <strong>{log.user?.name || 'System'}</strong>
                </td>
                <td>
                  <span className="reference-activity-action">{log.label}</span>
                </td>
                <td>
                  {log.category
                    ? log.category[0].toUpperCase() + log.category.slice(1)
                    : 'Other'}
                </td>
                <td className="reference-activity-record">
                  {log.entityType && safeAppPath(log.link) ? (
                    <Link to={safeAppPath(log.link)} className="link">
                      {log.description || log.entityType}
                    </Link>
                  ) : (
                    log.description || log.entityType || '—'
                  )}
                </td>
                <td className="muted" style={{ whiteSpace: 'nowrap' }}>
                  {formatDateTime(log.createdAt)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pagination
        pagination={data?.pagination}
        onChange={(page) => setFilter({ page })}
      />
    </div>
  );
}
