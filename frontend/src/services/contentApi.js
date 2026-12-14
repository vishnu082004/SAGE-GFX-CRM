import api from './api';

// Google Apps Script can take 5-30 s when it has been idle. The backend waits
// up to 45 s for it, so content calls wait longer than the app-wide 15 s.
const SLOW = { timeout: 60000 };

/**
 * Content Calendar API. Items carry an `id` — the Google Sheet row ID — which
 * is displayed read-only in the calendar's ID column and used to address API
 * calls. The CRM's internal Prisma content ID is never exposed.
 */
const contentApi = {
  /** `refresh: true` reads the sheet now instead of the server's short-lived cache. */
  list: (params) =>
    api.get('/content', { params, ...SLOW }).then((r) => r.data.data),
  options: () => api.get('/content/options').then((r) => r.data.data),
  syncStatus: () =>
    api.get('/content/sync-status', SLOW).then((r) => r.data.data),
  /** { item, history, revisions, permissions } */
  detail: (id) => api.get(`/content/${id}`, SLOW).then((r) => r.data.data),
  create: (payload, requestId) =>
    api
      .post('/content', { ...payload, requestId }, SLOW)
      .then((r) => r.data.data.item),
  update: (id, payload) =>
    api.put(`/content/${id}`, payload, SLOW).then((r) => r.data.data.item),
  remove: (id) => api.delete(`/content/${id}`, SLOW).then((r) => r.data.data),
  /** Production deadline the server would calculate (final − 2 days, with the off-day rules). */
  productionDeadline: (finalDeadline) =>
    api
      .get('/content/production-deadline', { params: { finalDeadline } })
      .then((r) => r.data.data),
  action: (id, action, payload = {}) =>
    api
      .post(`/content/${id}/actions/${action}`, payload, SLOW)
      .then((r) => r.data.data),
  editorSubmit: (id, payload = {}) =>
    api
      .post(`/content/${id}/actions/editor-submit`, payload, SLOW)
      .then((r) => r.data.data.item),
};

export default contentApi;
