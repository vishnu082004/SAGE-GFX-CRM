import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  CalendarDays,
  CheckCircle2,
  Layers,
  Sheet,
  Table2,
} from 'lucide-react';

const SECTIONS = [
  { to: '/content/master', label: 'Master Calendar', icon: CalendarDays },
  { to: '/content/sheets', label: 'Daily Production Sheet', icon: Table2 },
  { to: '/content/workspaces', label: 'Department Workspaces', icon: Layers },
  {
    to: '/content/approvals',
    label: 'Approvals & Revisions',
    icon: CheckCircle2,
  },
  { to: '/content', label: '5-Col Sync Sheet', icon: Sheet },
];

export default function ContentCalendarSubnav() {
  return (
    <nav
      className="content-calendar-subnav"
      aria-label="Content Calendar sections"
    >
      {SECTIONS.map(({ to, label, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          end={to === '/content'}
          className={({ isActive }) =>
            `content-calendar-subnav-link${isActive ? ' active' : ''}`
          }
        >
          <Icon size={14} aria-hidden="true" />
          <span>{label}</span>
        </NavLink>
      ))}
    </nav>
  );
}
