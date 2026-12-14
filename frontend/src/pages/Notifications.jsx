import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCheck, Mail, MailOpen } from 'lucide-react';

import notificationsApi, {
  NOTIFICATIONS_CHANGED,
  announceNotificationsChanged,
} from '../services/notificationsApi';
import { apiErrorMessage } from '../services/api';
import { NOTIFICATION_TYPE, optionsOf } from '../constants/labels';
import { formatDateTime, safeAppPath } from '../utils/format';
import Pill from '../components/Pill';
import Pagination from '../components/Pagination';

/** Notification center: the signed-in user's own notifications. */
export default function Notifications() {
  const [filters, setFilters] = useState({ status: 'all', type: '', page: 1 });
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const params = { limit: 20, page: filters.page, status: filters.status };
      if (filters.type) params.type = filters.type;
      setData(await notificationsApi.list(params));
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not load notifications'));
    }
  }, [filters]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    window.addEventListener(NOTIFICATIONS_CHANGED, load);
    return () => window.removeEventListener(NOTIFICATIONS_CHANGED, load);
  }, [load]);

  const set = (patch) =>
    setFilters((f) => ({ ...f, ...patch, page: patch.page ?? 1 }));

  async function toggle(n) {
    setBusyId(n.id);
    try {
      await (n.isRead
        ? notificationsApi.markUnread(n.id)
        : notificationsApi.markRead(n.id));
      announceNotificationsChanged();
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not update the notification'));
    } finally {
      setBusyId(null);
    }
  }

  async function markAll() {
    try {
      await notificationsApi.markAllRead();
      announceNotificationsChanged();
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not mark all as read'));
    }
  }

  const items = data?.notifications || [];

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Notifications</h1>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 14 }}>
            {data ? `${data.unreadCount} unread` : ' '}
          </p>
        </div>
        {data?.unreadCount > 0 && (
          <button type="button" className="btn" onClick={markAll}>
            <CheckCheck size={14} /> Mark all as read
          </button>
        )}
      </div>

      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}

      <div className="toolbar" style={{ alignItems: 'center' }}>
        <div className="segmented" role="group" aria-label="Show">
          {['all', 'unread', 'read'].map((s) => (
            <button
              key={s}
              type="button"
              className={filters.status === s ? 'active' : ''}
              aria-pressed={filters.status === s}
              onClick={() => set({ status: s })}
            >
              {s[0].toUpperCase() + s.slice(1)}
            </button>
          ))}
        </div>
        <select
          className="select"
          value={filters.type}
          onChange={(e) => set({ type: e.target.value })}
          aria-label="Filter by type"
        >
          <option value="">All types</option>
          {optionsOf(NOTIFICATION_TYPE).map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>

      <div className="card">
        {data && items.length === 0 && (
          <p className="empty" style={{ margin: 0 }}>
            {filters.status === 'unread'
              ? 'No unread notifications.'
              : 'No notifications.'}
          </p>
        )}
        <ul className="notif-list">
          {items.map((n) => (
            <li key={n.id} className={n.isRead ? '' : 'unread'}>
              <div className="notif-main">
                <div
                  style={{
                    display: 'flex',
                    gap: 8,
                    alignItems: 'center',
                    flexWrap: 'wrap',
                  }}
                >
                  <Pill map={NOTIFICATION_TYPE} value={n.type} />
                  {!n.isRead && (
                    <span className="unread-dot" aria-label="Unread" />
                  )}
                  <span className="muted" style={{ fontSize: 12 }}>
                    {formatDateTime(n.createdAt)}
                  </span>
                </div>
                <div className="notif-title">
                  {safeAppPath(n.link) ? (
                    <Link
                      to={safeAppPath(n.link)}
                      className="link"
                      onClick={() =>
                        !n.isRead &&
                        notificationsApi
                          .markRead(n.id)
                          .then(announceNotificationsChanged)
                          .catch(() => {})
                      }
                    >
                      {n.title}
                    </Link>
                  ) : (
                    n.title
                  )}
                </div>
                {n.message && (
                  <div className="muted" style={{ fontSize: 13 }}>
                    {n.message}
                  </div>
                )}
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => toggle(n)}
                disabled={busyId === n.id}
                aria-label={n.isRead ? 'Mark as unread' : 'Mark as read'}
                title={n.isRead ? 'Mark as unread' : 'Mark as read'}
              >
                {n.isRead ? <Mail size={13} /> : <MailOpen size={13} />}
              </button>
            </li>
          ))}
        </ul>
      </div>

      <Pagination
        pagination={data?.pagination}
        onChange={(page) => set({ page })}
      />
    </div>
  );
}
