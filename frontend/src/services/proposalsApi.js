import api from './api';

const proposalsApi = {
  list: (params = {}) => api.get('/proposals', { params }).then(r => r.data.data),
  options: () => api.get('/proposals/options').then(r => r.data.data),
  get: id => api.get(`/proposals/${id}`).then(r => r.data.data.proposal),
  create: payload => api.post('/proposals', payload).then(r => r.data.data.proposal),
  update: (id, payload) => api.put(`/proposals/${id}`, payload).then(r => r.data.data.proposal),
  remove: id => api.delete(`/proposals/${id}`).then(r => r.data.data),
  send: id => api.post(`/proposals/${id}/send`).then(r => r.data.data.proposal),
  revoke: id => api.post(`/proposals/${id}/revoke`).then(r => r.data.data),
  pdf: id => api.get(`/proposals/${id}/pdf`, { responseType: 'blob' }).then(r => r.data),
  agreements: id => api.get(`/proposals/${id}/agreements`).then(r => r.data.data.agreements),
  createAgreement: (id, terms) => api.post(`/proposals/${id}/agreements`, { terms }).then(r => r.data.data.agreement),
  sendAgreement: id => api.post(`/proposals/agreements/${id}/send`).then(r => r.data.data),
  agreementPdf: token => api.get(`/proposals/public/agreement/${token}/pdf`, { responseType: 'blob' }).then(r => r.data),
  signedAgreementPdf: id => api.get(`/proposals/agreements/${id}/signed-document`, { responseType: 'blob' }).then(r => r.data),
  publicGet: token => api.get(`/proposals/public/${token}`).then(r => r.data.data.proposal),
  publicPdf: token => api.get(`/proposals/public/${token}/pdf`, { responseType: 'blob' }).then(r => r.data),
  respond: (token, action, comment) => api.post(`/proposals/public/${token}/respond`, { action, comment }).then(r => r.data.data),
  publicAgreement: token => api.get(`/proposals/public/agreement/${token}`).then(r => r.data.data.agreement),
  signAgreement: (token, data) => api.post(`/proposals/public/agreement/${token}/sign`, data).then(r => r.data.data),
};

export default proposalsApi;
