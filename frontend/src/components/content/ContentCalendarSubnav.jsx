import React from 'react';
import { NavLink } from 'react-router-dom';

const SECTIONS = [
  ['/content/master', 'Master calendar'],
  ['/content/workspaces', 'Department workspaces'],
  ['/content/approvals', 'Client approvals & revisions'],
  ['/content', 'Sheet view'],
];

export default function ContentCalendarSubnav() {
  return <nav className="content-calendar-subnav" aria-label="Content Calendar sections">
    {SECTIONS.map(([to, label]) => <NavLink key={to} to={to} end={to === '/content'} className={({ isActive }) => `content-calendar-subnav-link${isActive ? ' active' : ''}`}>{label}</NavLink>)}
  </nav>;
}
