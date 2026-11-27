/** Role check against the database-backed user attached by `authenticate`. */
function isAdmin(user) {
  return String(user?.role?.name || '').toLowerCase() === 'admin';
}

module.exports = { isAdmin };
