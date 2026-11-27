import React from 'react';

/** Coloured label for an enum value, using a map from constants/labels. */
export default function Pill({ map, value, fallback = '—' }) {
  if (!value) return <span className="muted">{fallback}</span>;
  const entry = map[value] || { label: value, tone: 'grey' };
  return <span className={`pill pill-${entry.tone}`}>{entry.label}</span>;
}
