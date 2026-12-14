import api from './api';

const tasksApi = {
  list: (params) => api.get('/tasks', { params }).then((r) => r.data.data),
  dailySmmClients: (date) =>
    api.get('/tasks/daily-smm', { params: { date } }).then((r) => r.data.data),
  dailySmmChecklist: (clientId, date) =>
    api
      .get(`/tasks/daily-smm/${clientId}`, { params: { date } })
      .then((r) => r.data.data),
  saveDailySmmChecklist: (clientId, date, items) =>
    api
      .put(`/tasks/daily-smm/${clientId}`, { date, items })
      .then((r) => r.data.data),
  /** { task, comments, history, permissions } */
  detail: (id) => api.get(`/tasks/${id}`).then((r) => r.data.data),
  create: (payload) =>
    api.post('/tasks', payload).then((r) => r.data.data.task),
  update: (id, payload) =>
    api.put(`/tasks/${id}`, payload).then((r) => r.data.data.task),
  setStatus: (id, status) =>
    api.patch(`/tasks/${id}/status`, { status }).then((r) => r.data.data.task),
  setPriority: (id, priority) =>
    api
      .patch(`/tasks/${id}/priority`, { priority })
      .then((r) => r.data.data.task),
  assign: (id, assigneeId) =>
    api
      .patch(`/tasks/${id}/assign`, { assigneeId })
      .then((r) => r.data.data.task),
  addComment: (id, comment) =>
    api
      .post(`/tasks/${id}/comments`, { comment })
      .then((r) => r.data.data.comment),
  remove: (id) => api.delete(`/tasks/${id}`).then((r) => r.data.data),
};

export default tasksApi;
