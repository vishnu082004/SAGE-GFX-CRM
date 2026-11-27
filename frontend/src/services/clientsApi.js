import api from './api';

const clientsApi = {
  list: (params) => api.get('/clients', { params }).then((r) => r.data.data),
  options: () => api.get('/clients/options').then((r) => r.data.data.clients),
  /** Client 360° payload. */
  overview: (id) => api.get(`/clients/${id}/overview`).then((r) => r.data.data),
  create: (payload) => api.post('/clients', payload).then((r) => r.data.data.client),
  update: (id, payload) => api.put(`/clients/${id}`, payload).then((r) => r.data.data.client),
  setStatus: (id, status) =>
    api.patch(`/clients/${id}/status`, { status }).then((r) => r.data.data.client),
  remove: (id) => api.delete(`/clients/${id}`).then((r) => r.data.data),
};

export default clientsApi;
