export const DEPARTMENTS = ['SMM', 'SEO', 'Web Development', 'Designing', 'Cinematographer'];
export const CONTENT_DEPARTMENTS = DEPARTMENTS;
export const CONTENT_WORKSPACE_DEPARTMENTS = ['SMM', 'Designing', 'Cinematographer'];
export const CONTENT_CALENDAR_DEPARTMENTS = CONTENT_WORKSPACE_DEPARTMENTS;

export function canonicalDepartmentName(department) {
  const value = String(department || '').trim().toLowerCase();
  if (['design', 'graphic design'].includes(value)) return 'Designing';
  if (['video / reel editing', 'video editing', 'video and reel editing', 'video & reel editing'].includes(value)) return 'Cinematographer';
  return DEPARTMENTS.find((name) => name.toLowerCase() === value) || null;
}

export function workspaceDepartmentName(department) {
  const value = canonicalDepartmentName(department);
  return CONTENT_WORKSPACE_DEPARTMENTS.includes(value) ? value : null;
}

export function departmentClass(department) {
  if (department === 'SEO') return 'department-seo';
  if (department === 'SMM') return 'department-smm';
  if (department === 'Web Development') return 'department-web';
  if (department === 'Designing') return 'department-design';
  if (department === 'Cinematographer') return 'department-video';
  return 'department-unassigned';
}
