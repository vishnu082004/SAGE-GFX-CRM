/**
 * Chart colours derived from the brand, one fixed hue per series so the same
 * measure keeps its colour across charts. Status hues match the app's pills.
 */
export const SERIES = {
  open: '#3F7ED1',
  inProgress: '#8E6FD8',
  pending: '#C07DF4',
  overdue: '#D1453F',
  dueToday: '#D97706',
  completed: '#2E7D32',
};

export const AXIS = { stroke: 'var(--color-text-muted)', fontSize: 12 };
export const GRID = 'var(--color-border)';

export const tooltipStyle = {
  contentStyle: {
    background: 'var(--color-bg)',
    border: '1px solid var(--color-border)',
    borderRadius: 8,
    fontSize: 12,
    color: 'var(--color-text)',
  },
  labelStyle: { fontWeight: 600, color: 'var(--color-text)' },
  cursor: { fill: 'rgba(63, 126, 209, 0.08)' },
};
