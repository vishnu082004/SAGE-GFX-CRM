import React from 'react';

/** Clickable column header that shows the current sort direction. */
export default function SortHeader({ field, label, filters, onSort }) {
  const active = filters.sortBy === field;
  const arrow = active ? (filters.sortDir === 'desc' ? ' ↓' : ' ↑') : '';
  return (
    <th
      className="sortable"
      onClick={() => onSort(field)}
      aria-sort={
        active
          ? filters.sortDir === 'desc'
            ? 'descending'
            : 'ascending'
          : 'none'
      }
    >
      {label}
      {arrow}
    </th>
  );
}
