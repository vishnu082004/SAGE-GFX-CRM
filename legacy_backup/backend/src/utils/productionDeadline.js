/**
 * Production deadline rules — the single implementation, used by the workflow,
 * the preview endpoint, and recalculation when a final deadline changes.
 *
 * All dates are calendar days as "YYYY-MM-DD" strings. Arithmetic is done on
 * UTC-midnight instants, so it is immune to the server timezone and to daylight
 * saving. Nothing here reads the clock unless `today` is omitted.
 *
 * RULES (in order):
 *   1. A final deadline is required and must be a real calendar date
 *      ("2026-02-30" is rejected, not rolled over to March).
 *   2. A final deadline before today is rejected — there is no valid production
 *      window left; the final deadline must be corrected first.
 *   3. Production deadline = final deadline − LEAD_DAYS (2) calendar days.
 *   4. If that lands on a weekly off day, move it EARLIER to the nearest working
 *      day. Never later: later would eat into the time reserved before the final.
 *   5. If the result is before today (the window has been squeezed), it becomes
 *      today and the task is flagged `compressed`.
 *   6. Priority from working time left until the production deadline:
 *      compressed or due today/tomorrow -> urgent, 2–3 days -> high, else medium.
 */

const LEAD_DAYS = 2;
const DAY_MS = 86400000;

class DeadlineError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

/** Strict YYYY-MM-DD: the parsed date must round-trip to the same string. */
function parseDateKey(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return date;
}

const toKey = (date) => date.toISOString().slice(0, 10);
const addDays = (date, n) => new Date(date.getTime() + n * DAY_MS);
const daysBetween = (from, to) => Math.round((to.getTime() - from.getTime()) / DAY_MS);

function isValidDateKey(value) {
  return parseDateKey(value) !== null;
}

/**
 * @param {string} finalDeadline      YYYY-MM-DD
 * @param {object} opts
 * @param {string} opts.today         YYYY-MM-DD in the business timezone (required
 *                                    for determinism; the caller supplies it)
 * @param {number[]} opts.weeklyOffDays  0 = Sunday … 6 = Saturday
 */
function computeProductionDeadline(finalDeadline, { today, weeklyOffDays = [0] } = {}) {
  if (finalDeadline === null || finalDeadline === undefined || finalDeadline === '') {
    throw new DeadlineError(
      'FINAL_DEADLINE_REQUIRED',
      'Set a final deadline for this content before assigning production'
    );
  }

  const final = parseDateKey(finalDeadline);
  if (!final) {
    throw new DeadlineError('INVALID_DATE', `"${finalDeadline}" is not a valid date (use YYYY-MM-DD)`);
  }

  const todayDate = parseDateKey(today);
  if (!todayDate) throw new DeadlineError('INVALID_DATE', 'today must be a valid YYYY-MM-DD date');

  if (final < todayDate) {
    throw new DeadlineError(
      'FINAL_DEADLINE_PASSED',
      `The final deadline (${finalDeadline}) has already passed. Update it before assigning production.`
    );
  }

  const offDays = new Set(weeklyOffDays);
  if (offDays.size >= 7) throw new DeadlineError('INVALID_CONFIG', 'Every weekday is configured as an off day');

  const raw = addDays(final, -LEAD_DAYS);
  let deadline = raw;
  while (offDays.has(deadline.getUTCDay())) deadline = addDays(deadline, -1);
  const movedForOffDay = deadline.getTime() !== raw.getTime();

  let compressed = false;
  if (deadline < todayDate) {
    deadline = todayDate;
    compressed = true;
  }

  const daysLeft = daysBetween(todayDate, deadline);
  const priority = compressed || daysLeft <= 1 ? 'urgent' : daysLeft <= 3 ? 'high' : 'medium';

  const notes = [];
  if (movedForOffDay) notes.push(`${toKey(raw)} is a weekly off day, so production is due on the previous working day`);
  if (compressed) notes.push('Less than the standard 2-day production window remains, so production is due today');

  return {
    finalDeadline: toKey(final),
    productionDeadline: toKey(deadline),
    rawDeadline: toKey(raw),
    movedForOffDay,
    compressed,
    daysLeft,
    priority,
    notes,
  };
}

module.exports = { computeProductionDeadline, isValidDateKey, parseDateKey, DeadlineError, LEAD_DAYS };
