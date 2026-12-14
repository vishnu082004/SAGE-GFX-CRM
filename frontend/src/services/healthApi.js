import api from './api';

const healthApi = {
  check: (config = {}) =>
    api
      .get('/health', { timeout: 1000, ...config })
      .then((response) => response.data),
};

export default healthApi;
