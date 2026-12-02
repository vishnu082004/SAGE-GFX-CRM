import api from './api';

const leadsApi = {
  list: () => api.get('/leads').then((r) => r.data.data.leads),
  create: (payload) => api.post('/leads', payload).then((r) => r.data.data.lead),
  update: (id, payload) => api.put(`/leads/${id}`, payload).then((r) => r.data.data.lead),
  remove: (id) => api.delete(`/leads/${id}`).then((r) => r.data.data),
};

export default leadsApi;
