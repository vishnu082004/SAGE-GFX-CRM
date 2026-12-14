import api from './api';

const SLOW = { timeout: 60000 };

function unwrap(response) {
  const body = response?.data;
  if (
    body?.success !== true ||
    !Object.prototype.hasOwnProperty.call(body, 'data')
  ) {
    const error = new Error(
      body?.message || 'The content workspace returned an invalid response.'
    );
    error.code = body?.code || 'WORKSPACE_BAD_RESPONSE';
    throw error;
  }
  return body.data;
}

const workspaceList = (department) =>
  api
    .get('/content/workspace/actions/workspaceList', {
      params: { department },
      ...SLOW,
    })
    .then(unwrap);
const workspaceGet = (department) =>
  api
    .get('/content/workspace/actions/workspaceGet', {
      params: { department },
      ...SLOW,
    })
    .then(unwrap);
const historicalWorkspace = (department) =>
  api
    .get('/content/workspace/historical', { params: { department }, ...SLOW })
    .then(unwrap);
const workspaceSave = (workspace) =>
  api
    .post('/content/workspace/actions/workspaceSave', workspace, SLOW)
    .then(unwrap);
const action = (name, input) =>
  api.post(`/content/workspace/actions/${name}`, input, SLOW).then(unwrap);

const contentWorkspaceApi = {
  list: workspaceList,
  save: workspaceSave,
  workspaceList,
  workspaceGet,
  historicalWorkspace,
  workspaceSave,
  workspaceAddRow: (input) => action('workspaceAddRow', input),
  workspaceUpdateCell: (input) => action('workspaceUpdateCell', input),
  workspaceDeleteRow: (input) => action('workspaceDeleteRow', input),
  workspaceAddColumn: (input) => action('workspaceAddColumn', input),
  workspaceUpdateHeader: (input) => action('workspaceUpdateHeader', input),
  workspaceDeleteColumn: (input) => action('workspaceDeleteColumn', input),
};

export default contentWorkspaceApi;
