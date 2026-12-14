import api from './api';

const departmentsApi = {
  list: (params = {}) =>
    api.get('/departments', { params }).then((r) => r.data.data.departments),

  create: (payload) =>
    api.post('/departments', payload).then((r) => r.data.data.department),

  update: (id, payload) =>
    api.put(`/departments/${id}`, payload).then((r) => r.data.data.department),
};

export default departmentsApi;
