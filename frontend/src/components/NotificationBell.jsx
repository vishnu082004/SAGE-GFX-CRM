import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bell, CheckCheck } from 'lucide-react';

import notificationsApi, { NOTIFICATIONS_CHANGED, announceNotificationsChanged } from '../services/notificationsApi';
import { NOTIFICATION_TYPE } from '../constants/labels';
import Pill from './Pill';
import { Loading } from './States';
import { safeAppPath } from '../utils/format';

const POLL_MS = 60000;

function timeAgo(value) {
  const s = Math.floor((Date.now() - new Date(value).getTime()) / 1000);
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
  const [count, setCount] = useState(0);
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);
  const panelRef = useRef(null);
  const navigate = useNavigate();

  const refreshCount = useCallback(() => {
    notificationsApi.unreadCount().then(setCount).catch(() => {});
  }, []);

  const loadRecent = useCallback(async () => {
    try {
      const data = await notificationsApi.list({ limit: 8 });
      setItems(data.notifications);
      setCount(data.unreadCount);
      setError(null);
    } catch {
      setError('Could not load notifications');
    }
  }, []);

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
    loadRecent();
    const onDocClick = (e) => {
      if (panelRef.current && !panelRef.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, loadRecent]);

  async function openItem(n) {
    if (!n.isRead) {
      const result = await notificationsApi.markRead(n.id).catch(() => null);
      if (result) setCount(result.unreadCount);
      announceNotificationsChanged();
    }
    setOpen(false);
    if (safeAppPath(n.link)) navigate(safeAppPath(n.link));
  }

  async function markAll() {
    await notificationsApi.markAllRead().catch(() => {});
    announceNotificationsChanged();
    loadRecent();
  }

  return (
    <div className="bell" ref={panelRef}>
      <button
        type="button"
        className="icon-btn bell-button"
        onClick={() => setOpen((v) => !v)}
        aria-label={count ? `Notifications, ${count} unread` : 'Notifications'}
        aria-expanded={open}
      >
        <Bell size={18} />
        {count > 0 && <span className="bell-badge">{count > 99 ? '99+' : count}</span>}
      </button>

      {open && (
        <div className="bell-panel" role="dialog" aria-label="Notifications">
          <div className="bell-head">
            <strong>Notifications</strong>
            {count > 0 && (
              <button type="button" className="btn btn-sm" onClick={markAll}>
                <CheckCheck size={13} /> Mark all read
              </button>
            )}
          </div>

          {error && <p className="muted" style={{ padding: 12, margin: 0 }}>{error}</p>}
          {!error && items === null && <div style={{ padding: 12 }}><Loading /></div>}
          {items && items.length === 0 && <p className="muted" style={{ padding: 12, margin: 0 }}>You’re all caught up.</p>}

          {items && items.length > 0 && (
            <ul className="bell-list">
              {items.map((n) => (
                <li key={n.id}>
                  <button type="button" className={`bell-item${n.isRead ? '' : ' unread'}`} onClick={() => openItem(n)}>
                    <span className="bell-item-top">
                      <Pill map={NOTIFICATION_TYPE} value={n.type} />
                      <span className="muted" style={{ fontSize: 11 }}>{timeAgo(n.createdAt)}</span>
                    </span>
                    <span className="bell-item-title">{n.title}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="bell-foot">
            <Link to="/notifications" onClick={() => setOpen(false)} className="link" style={{ fontSize: 13 }}>
              View all notifications
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
