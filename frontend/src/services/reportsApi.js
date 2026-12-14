import api from './api';

const reportsApi = {
  options: () => api.get('/reports/options').then((r) => r.data.data),
  performance: (params) =>
    api.get('/reports/performance', { params }).then((r) => r.data.data),
  myPerformance: (params) =>
    api.get('/reports/my-performance', { params }).then((r) => r.data.data),
  /** type: employee | client | department */
  get: (type, params) =>
    api.get(`/reports/${type}`, { params }).then((r) => r.data.data),

  /**
   * Downloads an export. Goes through Axios (not a plain link) so the bearer
   * token is sent; the file name comes from the server's Content-Disposition.
   */
  async download(type, format, params) {
    const res = await api.get(`/reports/${type}/export`, {
      params: { ...params, format },
      responseType: 'blob',
      timeout: 120000,
    });
    const match = /filename="([^"]+)"/.exec(
      res.headers['content-disposition'] || ''
    );
    const name = match ? match[1] : `sage-${type}-report.${format}`;

    const url = URL.createObjectURL(res.data);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    return name;
  },
};

/** Blob error responses hide the API message; read it back out. */
export async function blobErrorMessage(err, fallback) {
  const data = err?.response?.data;
  if (data instanceof Blob) {
    try {
      return JSON.parse(await data.text()).message || fallback;
    } catch {
      return fallback;
    }
  }
  return err?.response?.data?.message || err?.message || fallback;
}

export default reportsApi;
