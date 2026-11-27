/**
 * Unit tests for the production deadline rules. No server or database.
 *
 *   npm run test:deadline
 *
 * Calendar fixtures (e.g. "2027-01-01 is a Friday") are asserted before use, so
 * a wrong assumption about the calendar fails loudly instead of passing wrongly.
 */
const { computeProductionDeadline, isValidDateKey } = require('../src/utils/productionDeadline');

let passed = 0;
let failed = 0;
const check = (cond, msg, extra) => {
  if (cond) { passed++; console.log('  PASS -', msg); }
  else { failed++; console.log('  FAIL -', msg, extra !== undefined ? ':: ' + JSON.stringify(extra) : ''); }
};

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const weekday = (key) => DAYS[new Date(`${key}T00:00:00Z`).getUTCDay()];
const fixture = (key, day) => check(weekday(key) === day, `fixture: ${key} is a ${day}`, weekday(key));

const calc = (final, today, weeklyOffDays = [0]) => computeProductionDeadline(final, { today, weeklyOffDays });
const errorCode = (fn) => { try { fn(); return null; } catch (e) { return e.code; } };

console.log('\n[1] Normal dates');
fixture('2026-09-10', 'Thursday');
fixture('2026-09-08', 'Tuesday');
let r = calc('2026-09-10', '2026-09-01');
check(r.productionDeadline === '2026-09-08', 'spec example: final 10 September -> production 8 September', r);
check(!r.movedForOffDay && !r.compressed, 'no adjustment needed');
check(r.priority === 'medium' && r.daysLeft === 7, 'a week of lead time -> medium priority', r);

// Relative to the real clock — no hardcoded dates.
const todayKey = new Date().toISOString().slice(0, 10);
const plus = (n) => new Date(Date.parse(`${todayKey}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
let offset = 20;
while (weekday(plus(offset - 2)) === 'Sunday') offset += 1;
r = calc(plus(offset), todayKey);
check(r.productionDeadline === plus(offset - 2), `relative to today: final +${offset}d -> production +${offset - 2}d`, r);

console.log('\n[2] Missing date');
for (const missing of [null, undefined, '']) {
  check(errorCode(() => calc(missing, '2026-09-01')) === 'FINAL_DEADLINE_REQUIRED', `final deadline ${JSON.stringify(missing)} -> FINAL_DEADLINE_REQUIRED`);
}

console.log('\n[3] Invalid date');
for (const bad of ['2026-02-30', '2026-02-29', '2026-13-01', '2026-00-10', '2026-04-31', 'abc', '10/09/2026', '2026-9-10', '2026-09-10T00:00:00Z', 20260910]) {
  check(errorCode(() => calc(bad, '2026-01-01')) === 'INVALID_DATE', `${JSON.stringify(bad)} -> INVALID_DATE (not rolled over)`);
}
check(isValidDateKey('2028-02-29') && !isValidDateKey('2027-02-29'), '29 February is valid only in a leap year');
check(errorCode(() => computeProductionDeadline('2026-09-10', { today: 'yesterday' })) === 'INVALID_DATE', 'an invalid "today" is rejected too');

console.log('\n[4] Past date');
check(errorCode(() => calc('2026-08-31', '2026-09-01')) === 'FINAL_DEADLINE_PASSED', 'final deadline yesterday -> FINAL_DEADLINE_PASSED');
check(errorCode(() => calc('2025-12-31', '2026-09-01')) === 'FINAL_DEADLINE_PASSED', 'final deadline last year -> FINAL_DEADLINE_PASSED');
fixture('2026-09-02', 'Wednesday');
r = calc('2026-09-02', '2026-09-02');
check(r.productionDeadline === '2026-09-02' && r.compressed && r.priority === 'urgent', 'final deadline today -> production today, compressed, urgent', r);
r = calc('2026-09-03', '2026-09-02');
check(r.productionDeadline === '2026-09-02' && r.compressed && r.priority === 'urgent', 'final deadline tomorrow -> production today, compressed, urgent', r);
r = calc('2026-09-04', '2026-09-02');
check(r.productionDeadline === '2026-09-02' && !r.compressed && r.priority === 'urgent', 'final in 2 days -> production today (exactly the standard window), urgent', r);

console.log('\n[5] Weekend date');
fixture('2026-09-15', 'Tuesday');
fixture('2026-09-13', 'Sunday');
r = calc('2026-09-15', '2026-09-01');
check(r.rawDeadline === '2026-09-13' && r.productionDeadline === '2026-09-12' && r.movedForOffDay, 'production falls on Sunday (off) -> moved EARLIER to Saturday', r);
check(r.notes.length === 1 && /weekly off day/.test(r.notes[0]), 'the adjustment is explained in notes');
r = calc('2026-09-15', '2026-09-01', [0, 6]);
check(r.productionDeadline === '2026-09-11' && weekday(r.productionDeadline) === 'Friday', 'with Saturday + Sunday off -> moved to Friday', r);
fixture('2026-09-14', 'Monday');
r = calc('2026-09-14', '2026-09-01');
check(r.productionDeadline === '2026-09-12' && !r.movedForOffDay, 'production on Saturday is fine when only Sunday is off', r);
fixture('2026-09-20', 'Sunday');
r = calc('2026-09-20', '2026-09-01');
check(r.productionDeadline === '2026-09-18' && weekday(r.productionDeadline) === 'Friday', 'a final deadline on a Sunday -> production Friday', r);
r = calc('2026-09-15', '2026-09-01', [5, 6, 0]);
check(r.productionDeadline === '2026-09-10' && weekday(r.productionDeadline) === 'Thursday', 'several consecutive off days (Fri–Sun) -> Thursday', r);
fixture('2026-09-12', 'Saturday');
r = calc('2026-09-15', '2026-09-12', [0, 6]);
check(r.productionDeadline === '2026-09-12' && r.compressed, 'moving back for the weekend would pass today -> today, compressed', r);
check(errorCode(() => calc('2026-09-15', '2026-09-01', [0, 1, 2, 3, 4, 5, 6])) === 'INVALID_CONFIG', 'all seven days off is a configuration error, not an infinite loop');

console.log('\n[6] Month boundary');
fixture('2026-10-01', 'Thursday');
r = calc('2026-10-01', '2026-09-01');
check(r.productionDeadline === '2026-09-29', '1 October -> 29 September', r);
fixture('2026-03-02', 'Monday');
r = calc('2026-03-02', '2026-01-01');
check(r.productionDeadline === '2026-02-28', '2 March 2026 (non-leap) -> 28 February', r);
fixture('2028-03-02', 'Thursday');
r = calc('2028-03-02', '2028-01-01');
check(r.productionDeadline === '2028-02-29', '2 March 2028 (leap year) -> 29 February', r);
fixture('2026-03-01', 'Sunday');
r = calc('2026-03-01', '2026-01-01');
check(r.productionDeadline === '2026-02-27', '1 March 2026 -> 27 February', r);
fixture('2026-05-31', 'Sunday');
fixture('2026-06-01', 'Monday');
r = calc('2026-06-01', '2026-05-01');
check(r.rawDeadline === '2026-05-30' && r.productionDeadline === '2026-05-30', '1 June -> 30 May (Saturday, working)', r);
fixture('2026-06-02', 'Tuesday');
r = calc('2026-06-02', '2026-05-01');
check(r.rawDeadline === '2026-05-31' && r.productionDeadline === '2026-05-30', '2 June -> 31 May is Sunday -> 30 May (crosses month AND off-day rule)', r);

console.log('\n[7] Year boundary');
fixture('2027-01-01', 'Friday');
r = calc('2027-01-01', '2026-12-01');
check(r.productionDeadline === '2026-12-30', '1 January 2027 -> 30 December 2026', r);
r = calc('2027-01-02', '2026-12-01');
check(r.productionDeadline === '2026-12-31', '2 January 2027 -> 31 December 2026', r);
fixture('2029-01-02', 'Tuesday');
fixture('2028-12-31', 'Sunday');
r = calc('2029-01-02', '2028-12-01');
check(r.rawDeadline === '2028-12-31' && r.productionDeadline === '2028-12-30', '2 January 2029 -> 31 Dec 2028 is Sunday -> 30 December', r);
r = calc('2027-01-01', '2026-12-31');
check(r.productionDeadline === '2026-12-31' && r.compressed, 'today 31 Dec, final 1 Jan -> production today (compressed across the year)', r);

console.log('\n[8] Priority');
const pri = (final, today) => calc(final, today).priority;
check(pri('2026-09-24', '2026-09-01') === 'medium', 'plenty of time -> medium');
check(pri('2026-09-08', '2026-09-03') === 'high', '3 days left -> high');
check(pri('2026-09-07', '2026-09-03') === 'high', '2 days left -> high');
check(pri('2026-09-06', '2026-09-03') === 'urgent', '1 day left -> urgent');

console.log('\n[9] Purity');
const before = JSON.stringify(calc('2026-09-10', '2026-09-01'));
check(JSON.stringify(calc('2026-09-10', '2026-09-01')) === before, 'same inputs -> same output (no clock or state dependence)');

console.log(`\n================  ${passed} passed, ${failed} failed  ================\n`);
if (failed) process.exitCode = 1;
