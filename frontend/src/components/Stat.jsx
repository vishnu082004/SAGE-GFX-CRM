import React from 'react';

/** Single summary figure on a detail page's stats row. */
export default function Stat({ value, label, warn = false }) {
  return (
    <div className={`stat${warn ? ' warn' : ''}`}>
      <div className="stat-value">{value}</div>
      <div className="stat-label">{label}</div>
    </div>
  );
}
