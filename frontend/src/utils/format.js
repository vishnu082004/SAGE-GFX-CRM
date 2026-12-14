/**
 * DATE columns arrive as UTC-midnight ISO strings. Formatting from the string
 * itself (not through a local Date object) keeps the calendar day stable in
 * every timezone; converting to local time would show the previous day for
 * anyone west of UTC.
 */
const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function formatDate(value) {
  if (!value) return '—';
  const [y, m, d] = String(value).slice(0, 10).split('-');
  if (!y || !m || !d) return '—';
  return `${Number(d)} ${MONTHS[Number(m) - 1]} ${y}`;
}

/** Value for <input type="date">. */
export function toDateInput(value) {
  return value ? String(value).slice(0, 10) : '';
}

/** TIME columns arrive as 1970-01-01THH:MM:00Z. */
export function toTimeInput(value) {
  return value ? String(value).slice(11, 16) : '';
}

/** Real timestamps (created, updated, changed) are shown in local time. */
export function formatDateTime(value) {
  if (!value) return '—';
  return new Date(value).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

/** 445 -> "7h 25m"; 0 -> "0m". */
export function formatMinutes(minutes) {
  if (minutes === null || minutes === undefined) return '—';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m}m`;
  return m ? `${h}h ${m}m` : `${h}h`;
}

/** Clock time of a real timestamp, in the viewer's local time. */
export function formatTime(value) {
  if (!value) return '—';
  return new Date(value).toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });
}

/** Current month as YYYY-MM in local time. */
export function currentMonth() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** Today as YYYY-MM-DD in local time. */
export function todayKey() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** "2026-06" -> "June 2026". */
export function formatMonth(month) {
  if (!month) return '';
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });
}

export function daysLabel(days) {
  if (days === null || days === undefined) return null;
  if (days === 0) return 'Due today';
  if (days > 0) return `${days} day${days === 1 ? '' : 's'} left`;
  return `${-days} day${days === -1 ? '' : 's'} overdue`;
}

/**
 * Returns the URL only if it is an absolute http(s) link, otherwise null.
 * Text that reaches the page from outside the CRM (for example a Post Link
 * typed straight into the Google Sheet) must never become a `javascript:` or
 * `data:` link, so any other value is shown as plain text instead.
 */
export function safeHttpUrl(value) {
  if (typeof value !== 'string') return null;
  const v = value.trim();
  try {
    const url = new URL(v);
    return url.protocol === 'http:' || url.protocol === 'https:'
      ? url.href
      : null;
  } catch {
    return null;
  }
}

/**
 * In-app links that come from the API (notification and activity-log links)
 * are followed only when they are plain paths inside this app: one leading
 * "/", and no "//", backslash or scheme that a browser could treat as another
 * site. Anything else is not rendered as a link.
 */
export function safeAppPath(value) {
  if (typeof value !== 'string') return null;
  return /^\/(?![/\\])[^\s\\]*$/.test(value) &&
    !/^\/[a-z][a-z0-9+.-]*:/i.test(value)
    ? value
    : null;
}
