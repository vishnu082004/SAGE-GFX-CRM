import api from './api';

const leadsApi = {
  list: () => api.get('/leads').then((r) => r.data.data.leads),
  create: (payload) =>
    api.post('/leads', payload).then((r) => r.data.data.lead),
  update: (id, payload) =>
    api.put(`/leads/${id}`, payload).then((r) => r.data.data.lead),
  remove: (id) => api.delete(`/leads/${id}`).then((r) => r.data.data),
  proposals: (id) =>
    api.get(`/leads/${id}/proposals`).then((r) => r.data.data.proposals),
  createProposal: (id, payload) =>
    api
      .post(`/leads/${id}/proposals`, payload)
      .then((r) => r.data.data.proposal),
  setProposalStatus: (proposalId, status) =>
    api
      .patch(`/leads/proposals/${proposalId}/status`, { status })
      .then((r) => r.data.data.proposal),
  updateProposalAgreement: (proposalId, payload) =>
    api
      .put(`/leads/proposals/${proposalId}/agreement`, payload)
      .then((r) => r.data.data.proposal),
};

export default leadsApi;
