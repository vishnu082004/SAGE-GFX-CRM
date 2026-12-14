import api from './api';

const projectsApi = {
  list: (params) => api.get('/projects', { params }).then((r) => r.data.data),
  options: (params) =>
    api.get('/projects/options', { params }).then((r) => r.data.data.projects),
  detail: (id) => api.get(`/projects/${id}/detail`).then((r) => r.data.data),
  create: (payload) =>
    api.post('/projects', payload).then((r) => r.data.data.project),
  update: (id, payload) =>
    api.put(`/projects/${id}`, payload).then((r) => r.data.data.project),
  setMembers: (id, memberIds) =>
    api
      .put(`/projects/${id}/members`, { memberIds })
      .then((r) => r.data.data.team),
  createMilestone: (id, payload) =>
    api
      .post(`/projects/${id}/milestones`, payload)
      .then((r) => r.data.data.milestone),
  updateMilestone: (id, milestoneId, payload) =>
    api
      .patch(`/projects/${id}/milestones/${milestoneId}`, payload)
      .then((r) => r.data.data.milestone),
  removeMilestone: (id, milestoneId) =>
    api
      .delete(`/projects/${id}/milestones/${milestoneId}`)
      .then((r) => r.data.data),
  remove: (id) => api.delete(`/projects/${id}`).then((r) => r.data.data),
};

export default projectsApi;
