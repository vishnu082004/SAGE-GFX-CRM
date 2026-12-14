import api from './api';

/** The browser's calendar date, so "today" matches the user's clock, not UTC. */
function localToday() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const dashboardApi = {
  me: () =>
    api
      .get('/dashboard/me', { params: { today: localToday() } })
      .then((r) => r.data.data),
  smm: () => api.get('/dashboard/smm').then((r) => r.data.data),
  videoEditor: () =>
    api.get('/dashboard/video-editor').then((r) => r.data.data),
  admin: () => api.get('/dashboard/admin').then((r) => r.data.data),
  adminSmm: (params) =>
    api.get('/dashboard/admin/smm', { params }).then((r) => r.data.data),
};

export default dashboardApi;
