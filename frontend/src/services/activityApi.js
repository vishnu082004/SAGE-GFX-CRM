import api from './api';

/** Read-only: activity logs cannot be created, edited or deleted through the API. */
const activityApi = {
  list: (params) =>
    api.get('/activity-logs', { params }).then((r) => r.data.data),
  options: () => api.get('/activity-logs/options').then((r) => r.data.data),
};

export default activityApi;
