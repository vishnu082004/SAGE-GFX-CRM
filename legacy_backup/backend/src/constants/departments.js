const DEPARTMENTS = ['SMM', 'SEO', 'Web Development', 'Designing', 'Cinematographer'];
const CONTENT_CALENDAR_DEPARTMENTS = ['SMM', 'Designing', 'Cinematographer'];

function canonicalDepartmentName(value) {
  const name = String(value || '').trim().toLowerCase();
  if (['design', 'graphic design'].includes(name)) return 'Designing';
  if (['video / reel editing', 'video editing', 'video and reel editing', 'video & reel editing'].includes(name)) return 'Cinematographer';
  return DEPARTMENTS.find((department) => department.toLowerCase() === name) || null;
}

function canAccessContentCalendar(actor) {
  return actor?.role?.name === 'admin' || CONTENT_CALENDAR_DEPARTMENTS.includes(canonicalDepartmentName(actor?.department?.name));
}

module.exports = { DEPARTMENTS, CONTENT_CALENDAR_DEPARTMENTS, canonicalDepartmentName, canAccessContentCalendar };
