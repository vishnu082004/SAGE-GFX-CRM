const ApiError = require('../utils/ApiError');
const sheet = require('../integrations/googleSheets/contentSheetClient');
const { isAdmin } = require('../utils/access');

// These worksheet identifiers are part of the deployed Apps Script contract.
// Keep them stable and translate the new CRM names at this boundary.
const DEPARTMENTS = ['SMM', 'Graphic Design', 'Video & Reel Editing'];
const MUTATION_ACTIONS = ['workspaceAddRow', 'workspaceUpdateCell', 'workspaceDeleteRow', 'workspaceAddColumn', 'workspaceUpdateHeader', 'workspaceDeleteColumn'];

function normalizeDepartment(value) {
  const normalized = String(value || '').trim().toLowerCase();
  if (['designing', 'design'].includes(normalized)) return 'Graphic Design';
  if (['cinematographer', 'video / reel editing', 'video editing', 'video and reel editing'].includes(normalized)) return 'Video & Reel Editing';
  return DEPARTMENTS.find((department) => department.toLowerCase() === normalized) || null;
}

function assertReadable(actor, department) {
  if (canViewAll(actor)) return;
  const ownDepartment = normalizeDepartment(actor.department?.name);
  if (!ownDepartment || ownDepartment !== department) {
    throw ApiError.forbidden('You may only view your department workspace', 'WORKSPACE_DEPARTMENT_FORBIDDEN');
  }
}

function canViewAll(actor) {
  // Workspace visibility is department-scoped for every employee. The separate
  // content workflow's manager-department setting must not grant cross-dept access.
  return isAdmin(actor);
}

async function list(actor, department) {
  if (department === 'All Departments') {
    if (!canViewAll(actor)) throw ApiError.forbidden('You may only view your department workspace', 'WORKSPACE_DEPARTMENT_FORBIDDEN');
    const workspaces = await Promise.all(DEPARTMENTS.map((name) => sheet.workspaceList(name)));
    return { workspaces: Object.fromEntries(workspaces.map((workspace) => [workspace.department, workspace])), canManage: isAdmin(actor), canViewAll: true };
  }
  const normalized = normalizeDepartment(department);
  if (!normalized) throw ApiError.badRequest('Choose a supported department', 'INVALID_DEPARTMENT');
  assertReadable(actor, normalized);
  return { workspaces: { [normalized]: await sheet.workspaceList(normalized) }, canManage: isAdmin(actor), canViewAll: canViewAll(actor) };
}

async function get(actor, department) {
  if (department === 'All Departments') {
    if (!canViewAll(actor)) throw ApiError.forbidden('You may only view your department workspace', 'WORKSPACE_DEPARTMENT_FORBIDDEN');
    const workspaces = await Promise.all(DEPARTMENTS.map((name) => sheet.workspaceGet(name)));
    return { workspaces: Object.fromEntries(workspaces.map((workspace) => [workspace.department, workspace])), canManage: isAdmin(actor), canViewAll: true };
  }
  const normalized = normalizeDepartment(department);
  if (!normalized) throw ApiError.badRequest('Choose a supported department', 'INVALID_DEPARTMENT');
  assertReadable(actor, normalized);
  return { workspaces: { [normalized]: await sheet.workspaceGet(normalized) }, canManage: isAdmin(actor), canViewAll: canViewAll(actor) };
}

async function save(actor, workspace) {
  if (!isAdmin(actor)) throw ApiError.forbidden('Only Admins can change workspace data', 'ADMIN_ONLY');
  const department = normalizeDepartment(workspace.department);
  if (!department) throw ApiError.badRequest('Choose a supported department', 'INVALID_DEPARTMENT');
  return sheet.workspaceSave({ ...workspace, department });
}

async function mutate(actor, action, input) {
  if (!isAdmin(actor)) throw ApiError.forbidden('Only Admins can change workspace data', 'ADMIN_ONLY');
  if (action === 'workspaceSave') return save(actor, input);
  if (!MUTATION_ACTIONS.includes(action)) throw ApiError.badRequest(`Unsupported workspace action: ${action}`, 'WORKSPACE_ACTION_INVALID');
  const department = normalizeDepartment(input.department);
  if (!department) throw ApiError.badRequest('Choose a supported department', 'INVALID_DEPARTMENT');
  return sheet.workspaceAction(action, { ...input, department });
}

module.exports = { list, get, save, mutate, DEPARTMENTS, MUTATION_ACTIONS, normalizeDepartment };
