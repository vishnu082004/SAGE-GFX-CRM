import api from './api';

const contentApprovalApi = {
  list: () => api.get('/content/approvals').then((r) => r.data.data.approvals),
  history: (contentId) =>
    api
      .get(`/content/${contentId}/approvals`)
      .then((r) => r.data.data.approvals),
  submit: (contentId, payload) =>
    api
      .post(`/content/${contentId}/approvals/submit`, {
        ...payload,
        requestId: payload.requestId || globalThis.crypto?.randomUUID?.(),
      })
      .then((r) => r.data.data.approval),
  respond: (approvalId, payload) =>
    api
      .patch(`/content/approvals/${approvalId}/response`, payload)
      .then((r) => r.data.data.approval),
  finalize: (approvalId) =>
    api
      .post(`/content/approvals/${approvalId}/finalize`)
      .then((r) => r.data.data.approval),
  revisions: () =>
    api.get('/content/revisions').then((r) => r.data.data.revisions),
  submitRevision: (contentId, submissionLink) =>
    api
      .post(`/content/${contentId}/revisions/submit`, { submissionLink })
      .then((r) => r.data.data.revision),
};

export default contentApprovalApi;
