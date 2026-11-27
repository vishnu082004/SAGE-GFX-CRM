import api from './api';

const healthApi = {
  check: () => api.get('/health', { timeout: 5000 }).then((response) => response.data),
};

export default healthApi;
