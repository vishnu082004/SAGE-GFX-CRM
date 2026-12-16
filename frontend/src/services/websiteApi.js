import api from './api';

const websiteApi = {
  dashboard: () => api.get('/website/dashboard').then(r => r.data.data),
  list: (params = {}) => api.get('/website/entries', { params }).then(r => r.data.data.entries),
  get: id => api.get(`/website/entries/${id}`).then(r => r.data.data.entry),
  create: payload => api.post('/website/entries', payload).then(r => r.data.data.entry),
  update: (id, payload) => api.put(`/website/entries/${id}`, payload).then(r => r.data.data.entry),
  action: (id, action, data = {}) => api.post(`/website/entries/${id}/${action}`, data).then(r => r.data.data.entry),
  restore: (id, version) => api.post(`/website/entries/${id}/restore/${version}`).then(r => r.data.data.entry),
  media: () => api.get('/website/media').then(r => r.data.data.media),
  upload: (file, altText) => { const body = new FormData(); body.append('file', file); body.append('alt_text', altText || ''); return api.post('/website/media/upload', body).then(r => r.data.data.media); },
  removeMedia: id => api.delete(`/website/media/${id}`).then(r => r.data.data),
  updateMedia: (id, altText) => api.patch(`/website/media/${id}/details`, { alt_text: altText }).then(r => r.data.data.media),
  enquiries: () => api.get('/website/enquiries').then(r => r.data.data.enquiries),
  publicContent: () => api.get('/website/public/content').then(r => r.data.data.content),
};

export default websiteApi;
