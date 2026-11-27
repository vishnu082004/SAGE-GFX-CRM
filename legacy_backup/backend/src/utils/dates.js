/**
 * DATE columns are stored as UTC midnight. "Today" is therefore also computed
 * at UTC midnight so comparisons such as "due before today" line up with the
 * stored values instead of drifting by the server's timezone offset.
 */
function startOfTodayUtc(now = new Date()) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

function addDaysUtc(date, days) {
  const d = new Date(date);
  d.setUTCDate(d.getUTCDate() + days);
  return d;
}

/** Whole days from today to `date` (negative once it has passed). */
function daysFromToday(date) {
  if (!date) return null;
  const ms = new Date(date).getTime() - startOfTodayUtc().getTime();
  return Math.round(ms / 86400000);
}

module.exports = { startOfTodayUtc, addDaysUtc, daysFromToday };
