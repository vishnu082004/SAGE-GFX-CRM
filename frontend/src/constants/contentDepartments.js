export const DEPARTMENTS = [
  'SEO',
  'SMM',
  'Web Development',
  'Videography',
  'Video Editing',
];
export const CONTENT_DEPARTMENTS = DEPARTMENTS;
export const CONTENT_WORKSPACE_DEPARTMENTS = DEPARTMENTS;
export const CONTENT_CALENDAR_DEPARTMENTS = CONTENT_WORKSPACE_DEPARTMENTS;

export function canonicalDepartmentName(department) {
  const value = String(department || '')
    .trim()
    .toLowerCase();
  // Historical department labels are intentionally not aliased into active
  // departments. Administrators must classify old assignments explicitly.
  return DEPARTMENTS.find((name) => name.toLowerCase() === value) || null;
}

export function isVideoEditorDepartment(department) {
  const value = String(department || '')
    .trim()
    .toLowerCase();
  return value === 'video editing' || value === 'video & reel editing';
}

export function workspaceDepartmentName(department) {
  const value = canonicalDepartmentName(department);
  return CONTENT_WORKSPACE_DEPARTMENTS.includes(value) ? value : null;
}

export function departmentClass(department) {
  if (department === 'SEO') return 'department-seo';
  if (department === 'SMM') return 'department-smm';
  if (department === 'Web Development') return 'department-web';
  if (department === 'Video Editing') return 'department-video-editing';
  if (department === 'Videography') return 'department-videography';
  return 'department-unassigned';
}
