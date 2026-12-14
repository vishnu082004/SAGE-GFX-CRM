import api from './api';

/** Fired after anything changes read state, so the bell and the page stay in sync. */
export const NOTIFICATIONS_CHANGED = 'sage:notifications-changed';
export const announceNotificationsChanged = () =>
  window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED));

const notificationsApi = {
  /** { notifications, unreadCount, pagination } — always the signed-in user's own. */
  list: (params) =>
    api.get('/notifications', { params }).then((r) => r.data.data),
  unreadCount: () =>
    api.get('/notifications/unread-count').then((r) => r.data.data.unreadCount),
  markRead: (id) =>
    api.patch(`/notifications/${id}/read`).then((r) => r.data.data),
  markUnread: (id) =>
    api.patch(`/notifications/${id}/unread`).then((r) => r.data.data),
  markAllRead: () =>
    api.patch('/notifications/read-all').then((r) => r.data.data),
};

export default notificationsApi;
