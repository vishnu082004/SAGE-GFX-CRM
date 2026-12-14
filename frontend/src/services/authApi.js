import api from './api';

const authApi = {
  login: (identifier, password, accountType = 'employee') =>
    api
      .post('/auth/login', { identifier, password, accountType })
      .then((r) => r.data.data),

  refresh: (refreshToken) =>
    api.post('/auth/refresh', { refreshToken }).then((r) => r.data.data),

  registrationOptions: () =>
    api.get('/auth/registration-options').then((r) => r.data.data),

  register: (payload) =>
    api.post('/auth/register', payload).then((r) => r.data),

  logout: () => api.post('/auth/logout').then((r) => r.data.data),

  me: () => api.get('/auth/me').then((r) => r.data.data.user),
};

export default authApi;
