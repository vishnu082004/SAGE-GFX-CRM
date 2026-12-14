import api from './api';

const usersApi = {
  /** Returns { users, pagination } so the caller can render page controls. */
  list: (params = {}) => api.get('/users', { params }).then((r) => r.data.data),

  getById: (id) => api.get(`/users/${id}`).then((r) => r.data.data.user),

  create: (payload) =>
    api.post('/users', payload).then((r) => r.data.data.user),

  update: (id, payload) =>
    api.put(`/users/${id}`, payload).then((r) => r.data.data.user),

  setStatus: (id, status) =>
    api.patch(`/users/${id}/status`, { status }).then((r) => r.data.data.user),

  issuePasswordReset: (id) =>
    api.post(`/users/${id}/password-reset`).then((r) => r.data.data),

  /** Active employees for assignment dropdowns (admin only). */
  options: () => api.get('/users/options').then((r) => r.data.data.users),

  roles: () => api.get('/users/roles').then((r) => r.data.data.roles),
  registrationRequests: () =>
    api.get('/users/registration-requests').then((r) => r.data.data),
  decideRegistration: (id, decision) =>
    api
      .patch(`/users/${id}/registration-approval`, { decision })
      .then((r) => r.data.data.user),
};

export default usersApi;
