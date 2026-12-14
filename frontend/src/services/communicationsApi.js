import api from './api';

/**
 * Communication history. A record's `content.id` is the Content Calendar id —
 * used only to link or filter, never rendered.
 */
const communicationsApi = {
  list: (params) =>
    api.get('/communications', { params }).then((r) => r.data.data),
  get: (id) =>
    api.get(`/communications/${id}`).then((r) => r.data.data.communication),
  create: (payload) =>
    api.post('/communications', payload).then((r) => r.data.data.communication),
  update: (id, payload) =>
    api
      .put(`/communications/${id}`, payload)
      .then((r) => r.data.data.communication),
};

export default communicationsApi;
