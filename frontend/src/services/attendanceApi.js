import api from './api';

const get = (url, params) => api.get(url, { params }).then((r) => r.data.data);

const attendanceApi = {
  myToday: () => get('/attendance/me/today'),
  myMonth: (month) => get('/attendance/me', month ? { month } : undefined),

  // admin
  daily: (params) => get('/attendance/daily', params),
  monthly: (params) => get('/attendance/monthly', params),
  userMonth: (userId, month) =>
    get(`/attendance/users/${userId}`, month ? { month } : undefined),
  sessions: (params) => get('/attendance/sessions', params),
  correctSession: (id, payload) =>
    api
      .patch(`/attendance/sessions/${id}`, payload)
      .then((r) => r.data.data.session),
};

export default attendanceApi;
