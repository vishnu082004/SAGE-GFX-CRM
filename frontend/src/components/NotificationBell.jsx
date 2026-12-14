import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bell, BellOff, Check, CheckCheck, ChevronRight } from 'lucide-react';

import notificationsApi, {
  NOTIFICATIONS_CHANGED,
  announceNotificationsChanged,
} from '../services/notificationsApi';
import { NOTIFICATION_TYPE } from '../constants/labels';
import Pill from './Pill';
import { Loading } from './States';
import { safeAppPath } from '../utils/format';

const POLL_MS = 60000;

function timeAgo(value) {
  if (!value) return '';
  const ts = new Date(value).getTime();
  if (Number.isNaN(ts)) return '';
  const s = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

/**
 * Unread badge + dropdown of recent notifications. Polls once a minute and
 * refreshes when the tab regains focus or another component changes read state.
 */
export default function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState('all');
  const [count, setCount] = useState(0);
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);
  const [markingAll, setMarkingAll] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const panelRef = useRef(null);
  const navigate = useNavigate();

  const refreshCount = useCallback(() => {
    notificationsApi
      .unreadCount()
      .then(setCount)
      .catch(() => {});
  }, []);

  const loadRecent = useCallback(
    async (activeTab = tab) => {
      try {
        const params = { limit: 10 };
        if (activeTab === 'unread') params.status = 'unread';
        const data = await notificationsApi.list(params);
        setItems(data.notifications);
        setCount(data.unreadCount);
        setError(null);
      } catch {
        setError('Could not load notifications');
      }
    },
    [tab]
  );

  useEffect(() => {
    refreshCount();
    const timer = setInterval(refreshCount, POLL_MS);
    const onChange = () => (open ? loadRecent() : refreshCount());
    window.addEventListener('focus', refreshCount);
    window.addEventListener(NOTIFICATIONS_CHANGED, onChange);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', refreshCount);
      window.removeEventListener(NOTIFICATIONS_CHANGED, onChange);
    };
  }, [refreshCount, loadRecent, open]);

  useEffect(() => {
    if (!open) return undefined;
    loadRecent(tab);
    const onDocClick = (e) => {
      if (panelRef.current && !panelRef.current.contains(e.target))
        setOpen(false);
    };
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, tab, loadRecent]);

  async function openItem(n) {
    if (!n.isRead) {
      const result = await notificationsApi.markRead(n.id).catch(() => null);
      if (result) setCount(result.unreadCount);
      announceNotificationsChanged();
    }
    setOpen(false);
    if (safeAppPath(n.link)) navigate(safeAppPath(n.link));
  }

  async function markSingleRead(e, n) {
    e.stopPropagation();
    if (n.isRead || busyId) return;
    setBusyId(n.id);
    try {
      const result = await notificationsApi.markRead(n.id);
      setCount(result.unreadCount);
      setItems((prev) =>
        prev
          ? tab === 'unread'
            ? prev.filter((item) => item.id !== n.id)
            : prev.map((item) =>
                item.id === n.id ? { ...item, isRead: true } : item
              )
          : prev
      );
      announceNotificationsChanged();
    } catch {
      // Keep UI state intact if network request fails.
    } finally {
      setBusyId(null);
    }
  }

  async function markAll() {
    if (markingAll) return;
    setMarkingAll(true);
    try {
      await notificationsApi.markAllRead();
      announceNotificationsChanged();
      await loadRecent(tab);
    } catch {
      setError('Could not mark all notifications as read');
    } finally {
      setMarkingAll(false);
    }
  }

  return (
    <div className="bell" ref={panelRef}>
      <button
        type="button"
        className="icon-btn bell-button"
        onClick={() => setOpen((v) => !v)}
        aria-label={count ? `Notifications, ${count} unread` : 'Notifications'}
        aria-expanded={open}
        aria-haspopup="dialog"
      >
        <Bell size={18} />
        {count > 0 && (
          <span className="bell-badge">{count > 99 ? '99+' : count}</span>
        )}
      </button>

      {open && (
        <div className="bell-panel" role="dialog" aria-label="Notifications">
          <div className="bell-head">
            <div className="bell-head-title">
              <strong>Notifications</strong>
              {count > 0 && (
                <span className="bell-head-count">{count} unread</span>
              )}
            </div>
            {count > 0 && (
              <button
                type="button"
                className="btn btn-sm bell-mark-all"
                onClick={markAll}
                disabled={markingAll}
              >
                <CheckCheck size={13} />{' '}
                {markingAll ? 'Updating…' : 'Mark all read'}
              </button>
            )}
          </div>

          <div
            className="bell-tabs"
            role="tablist"
            aria-label="Filter notifications"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'all'}
              className={`bell-tab${tab === 'all' ? ' active' : ''}`}
              onClick={() => setTab('all')}
            >
              All
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'unread'}
              className={`bell-tab${tab === 'unread' ? ' active' : ''}`}
              onClick={() => setTab('unread')}
            >
              Unread{count > 0 ? ` (${count > 99 ? '99+' : count})` : ''}
            </button>
          </div>

          {error && (
            <div className="bell-state-box">
              <p className="muted" style={{ margin: 0 }}>
                {error}
              </p>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => loadRecent(tab)}
              >
                Retry
              </button>
            </div>
          )}

          {!error && items === null && (
            <div className="bell-state-box">
              <Loading />
            </div>
          )}

          {!error && items && items.length === 0 && (
            <div className="bell-empty">
              <BellOff size={20} aria-hidden="true" />
              <strong>
                {tab === 'unread'
                  ? 'No unread notifications'
                  : 'You’re all caught up'}
              </strong>
              <span>
                {tab === 'unread'
                  ? 'Switch to All to see past updates.'
                  : 'New assignments and approvals will appear here.'}
              </span>
            </div>
          )}

          {!error && items && items.length > 0 && (
            <ul className="bell-list">
              {items.map((n) => (
                <li
                  key={n.id}
                  className={`bell-item${n.isRead ? '' : ' unread'}`}
                >
                  <button
                    type="button"
                    className="bell-item-main"
                    onClick={() => openItem(n)}
                  >
                    <span className="bell-item-top">
                      <span className="bell-item-meta">
                        {!n.isRead && (
                          <span className="unread-dot" aria-label="Unread" />
                        )}
                        <Pill map={NOTIFICATION_TYPE} value={n.type} />
                      </span>
                      <span className="bell-item-time">
                        {timeAgo(n.createdAt)}
                      </span>
                    </span>
                    <span className="bell-item-title">{n.title}</span>
                    {n.message && (
                      <span className="bell-item-message">{n.message}</span>
                    )}
                  </button>
                  {!n.isRead && (
                    <button
                      type="button"
                      className="bell-read-btn"
                      onClick={(e) => markSingleRead(e, n)}
                      disabled={busyId === n.id}
                      title="Mark as read"
                      aria-label={`Mark "${n.title}" as read`}
                    >
                      <Check size={14} />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}

          <div className="bell-foot">
            <Link
              to="/notifications"
              onClick={() => setOpen(false)}
              className="bell-foot-link"
            >
              View all notifications{' '}
              <ChevronRight size={14} aria-hidden="true" />
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
