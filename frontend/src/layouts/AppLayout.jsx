import React, { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LogOut,
  Home,
  Users,
  Building2,
  Briefcase,
  FolderKanban,
  ListChecks,
  Clock,
  CalendarCheck,
  CalendarDays,
  MessagesSquare,
  ScrollText,
  BarChart3,
  TrendingUp,
  UserPlus,
  Menu,
  X,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import NotificationBell from '../components/NotificationBell';
import GlobalSearch from '../components/GlobalSearch';
import ThemeToggle from '../components/ThemeToggle';
import ErrorBoundary from '../components/ErrorBoundary';
import { BrandMark } from '../components/States';
import useAuth from '../hooks/useAuth';
import useMediaQuery from '../hooks/useMediaQuery';
import { CONTENT_WORKSPACE_DEPARTMENTS, canonicalDepartmentName } from '../constants/contentDepartments';

const SECTIONS = [
  {
    title: 'Workspace',
    links: [
      { to: '/', label: 'Dashboard', icon: Home, end: true },
      { to: '/tasks', label: 'Tasks', icon: ListChecks },
      { to: '/projects', label: 'Projects', icon: FolderKanban },
      // { to: '/clients', label: 'Clients', icon: Briefcase },
      // { to: '/communications', label: 'Communications', icon: MessagesSquare },
      // { to: '/my-attendance', label: 'My attendance', icon: Clock },
    ],
  },
  {
    title: 'Team',
    roles: ['admin', 'department_manager'],
    links: [
      { to: '/employees', label: 'Employees', icon: Users },
    ],
  },
  {
    title: 'Administration',
    adminOnly: true,
    links: [
      { to: '/attendance', label: 'Attendance', icon: CalendarCheck },
      { to: '/departments', label: 'Departments', icon: Building2 },
      { to: '/performance', label: 'Performance', icon: TrendingUp },
      { to: '/leads', label: 'Leads', icon: UserPlus },
      { to: '/reports', label: 'Reports', icon: BarChart3 },
      { to: '/activity-logs', label: 'Activity Logs', icon: ScrollText },
    ],
  },
];

const initials = (name = '') =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('') || '?';

function Brand() {
  return (
    <Link to="/" className="brand" aria-label="Sage GFX CRM home">
      <BrandMark />
      <span className="brand-name">
        <strong>Sage GFX</strong>
        <span>CRM</span>
      </span>
    </Link>
  );
}

/**
 * App shell for signed-in users. Navigation items are filtered by role for
 * clarity — an employee is not shown links that would only 403. The API is
 * still what actually enforces access.
 *
 * Desktop (≥1024px): fixed black sidebar. Smaller screens: a top bar with a
 * menu button that opens the same sidebar as a drawer.
 */
export default function AppLayout() {
  const { user, logout, hasRole } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const compact = useMediaQuery('(max-width: 1023px)');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(() => location.pathname.startsWith('/content'));

  // Close the drawer on navigation, and when growing back to desktop.
  useEffect(() => setDrawerOpen(false), [location.key, compact]);
  useEffect(() => {
    if (location.pathname.startsWith('/content')) setCalendarOpen(true);
  }, [location.pathname]);

  useEffect(() => {
    if (!drawerOpen) return undefined;
    const onKey = (e) => e.key === 'Escape' && setDrawerOpen(false);
    document.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [drawerOpen]);

  async function handleLogout() {
    await logout();
    navigate('/login', { replace: true });
  }

  const canUseCalendar = hasRole('admin') || CONTENT_WORKSPACE_DEPARTMENTS.includes(canonicalDepartmentName(user?.department?.name));
  const sections = SECTIONS.filter((s) => (!s.adminOnly || hasRole('admin')) && (!s.roles || s.roles.some((role) => hasRole(role)))).map((section) => ({
    ...section,
    links: section.links.filter((link) => link.to !== '/content' || canUseCalendar),
  }));

  return (
    <div className="app-shell">
      {compact && (
        <header className="topbar">
          <button type="button" className="icon-btn" onClick={() => setDrawerOpen(true)} aria-label="Open menu" aria-expanded={drawerOpen} aria-controls="app-sidebar">
            <Menu size={22} />
          </button>
          <Brand />
          <span className="topbar-spacer" />
          {/* One bell only: here on small screens, in the sidebar on desktop. */}
          <NotificationBell />
        </header>
      )}

      {compact && drawerOpen && <div className="drawer-backdrop" onClick={() => setDrawerOpen(false)} aria-hidden="true" />}

      <aside
        id="app-sidebar"
        className={`sidebar${drawerOpen ? ' open' : ''}`}
        aria-label="Main navigation"
        {...(compact && !drawerOpen ? { inert: '' } : {})}
      >
        <div className="sidebar-top">
          <div className="sidebar-brand">
            <Brand />
            {compact ? (
              <button type="button" className="icon-btn" onClick={() => setDrawerOpen(false)} aria-label="Close menu">
                <X size={20} />
              </button>
            ) : (
              <NotificationBell />
            )}
          </div>
          <GlobalSearch />
        </div>

        <nav className="sidebar-nav">
          {sections.map((section) => (
            <div key={section.title} className="nav-section">
              <div className="nav-section-title">{section.title}</div>
                {section.title === 'Workspace' && canUseCalendar && (
                  <div className="calendar-nav-group" key="content-calendar">
                    <div className="calendar-nav-heading">
                      <NavLink to="/content/master" className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
                        <CalendarDays size={17} aria-hidden="true" />Content Calendar
                      </NavLink>
                      <button type="button" className="calendar-nav-toggle" onClick={() => setCalendarOpen((open) => !open)} aria-label={calendarOpen ? 'Collapse Content Calendar' : 'Expand Content Calendar'} aria-expanded={calendarOpen}>
                        {calendarOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                      </button>
                    </div>
                    {calendarOpen && <div className="calendar-nav-children">
                      <NavLink to="/content/master" className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}><CalendarCheck size={16} aria-hidden="true" />Master calendar</NavLink>
                      <NavLink to="/content/workspaces" className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}><Briefcase size={16} aria-hidden="true" />Department workspaces</NavLink>
                      <NavLink to="/content/approvals" className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}><MessagesSquare size={16} aria-hidden="true" />Client approvals &amp; revisions</NavLink>
                      <NavLink to="/content" end className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}><ListChecks size={16} aria-hidden="true" />Sheet view</NavLink>
                    </div>}
                  </div>
                )}
                {section.links.map(({ to, label, icon: Icon, end }) => (
                <NavLink key={to} to={to} end={end} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
                  <Icon size={17} aria-hidden="true" />
                  {label}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        {user && (
          <div className="sidebar-foot">
            <div className="user-chip">
              <span className="avatar" aria-hidden="true">{initials(user.name)}</span>
              <div className="user-chip-text">
                <div className="user-chip-name">{user.name}</div>
                <div className="user-chip-meta">
                  {user.role?.name}
                  {user.department?.name ? ` · ${user.department.name}` : ''}
                </div>
              </div>
            </div>
            <ThemeToggle />
            <div className="sidebar-actions">
              <button type="button" onClick={handleLogout} className="btn btn-sm">
                <LogOut size={14} />
                Log out
              </button>
            </div>
          </div>
        )}
      </aside>

      <main className="main" id="main">
        <div className="main-inner">
          {/* Keyed by navigation so a search link to the page you are already on
              re-reads its URL filters, and a crashed page recovers on the next click. */}
          <ErrorBoundary key={location.key}>
            <Outlet />
          </ErrorBoundary>
        </div>
      </main>
    </div>
  );
}
