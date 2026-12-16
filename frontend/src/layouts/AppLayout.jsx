import React, { useEffect, useState } from 'react';
import {
  Link,
  NavLink,
  Outlet,
  useLocation,
  useNavigate,
} from 'react-router-dom';
import {
  LogOut,
  Home,
  Users,
  Building2,
  Briefcase,
  FolderKanban,
  ListChecks,
  CalendarCheck,
  CalendarDays,
  MessagesSquare,
  ScrollText,
  BarChart3,
  TrendingUp,
  UserPlus,
  Bell,
  Menu,
  X,
  Plus,
  ClipboardCheck,
  FileText,
  Globe2,
} from 'lucide-react';
import NotificationBell from '../components/NotificationBell';
import GlobalSearch from '../components/GlobalSearch';
import ThemeToggle from '../components/ThemeToggle';
import ErrorBoundary from '../components/ErrorBoundary';
import { BrandMark } from '../components/States';
import useAuth from '../hooks/useAuth';
import useMediaQuery from '../hooks/useMediaQuery';
import {
  CONTENT_WORKSPACE_DEPARTMENTS,
  canonicalDepartmentName,
} from '../constants/contentDepartments';

const SECTIONS = [
  {
    title: 'Workspace',
    links: [
      { to: '/', label: 'Dashboard', icon: Home, end: true },
      { to: '/tasks', label: 'Tasks', icon: ListChecks },
      {
        to: '/tasks/daily-smm',
        label: 'Daily SMM Tasks',
        icon: ClipboardCheck,
        smmPage: true,
      },
      { to: '/projects', label: 'Projects', icon: FolderKanban },
      { to: '/leads', label: 'Leads', icon: UserPlus, adminOnly: true },
      { to: '/proposals', label: 'Proposals & Agreements', icon: FileText },
      { to: '/website', label: 'Website Management', icon: Globe2, adminOnly: true },
      { to: '/clients', label: 'Clients', icon: Briefcase },
      {
        to: '/content/master',
        label: 'Content Calendar',
        icon: CalendarDays,
        contentPage: true,
      },
      { to: '/communications', label: 'Communications', icon: MessagesSquare },
      {
        to: '/employees',
        label: 'Employees',
        icon: Users,
        roles: ['admin', 'department_manager'],
      },
    ],
  },
  {
    title: 'Administration',
    links: [
      {
        to: '/attendance',
        label: 'Attendance',
        icon: CalendarCheck,
        adminOnly: true,
      },
      {
        to: '/departments',
        label: 'Departments',
        icon: Building2,
        adminOnly: true,
      },
      {
        to: '/performance',
        label: 'Performance',
        icon: TrendingUp,
        adminOnly: true,
      },
      { to: '/reports', label: 'Reports', icon: BarChart3, adminOnly: true },
      {
        to: '/activity-logs',
        label: 'Activity Logs',
        icon: ScrollText,
        adminOnly: true,
      },
    ],
  },
];

const initials = (name = '') =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('') || '?';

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
  const boundaryParams = new URLSearchParams(location.search);
  if (boundaryParams.get('create') === '1') boundaryParams.delete('create');
  const pageResetKey = `${location.pathname}?${boundaryParams.toString()}`;

  // Close the drawer on navigation, and when growing back to desktop.
  useEffect(() => setDrawerOpen(false), [location.key, compact]);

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

  const canUseCalendar =
    hasRole('admin') ||
    CONTENT_WORKSPACE_DEPARTMENTS.includes(
      canonicalDepartmentName(user?.department?.name)
    );
  const canUseSmm =
    hasRole('admin') ||
    canonicalDepartmentName(user?.department?.name) === 'SMM';
  const canCreateTeamTask = hasRole('admin') || hasRole('department_manager');
  const performanceLink = hasRole('employee')
    ? { to: '/my-performance', label: 'Performance', icon: TrendingUp }
    : null;
  const sections = SECTIONS.map((section) => ({
    ...section,
    links: section.links
      .map((link) =>
        link.to === '/performance' && performanceLink ? performanceLink : link
      )
      .filter(
        (link) =>
          (!link.adminOnly || hasRole('admin')) &&
          (!link.roles || link.roles.some((role) => hasRole(role))) &&
          (!link.contentPage || canUseCalendar) &&
          (!link.smmPage || canUseSmm)
      ),
  })).filter((section) => section.links.length > 0);

  return (
    <div className="app-shell">
      {compact && (
        <header className="topbar">
          <button
            type="button"
            className="icon-btn"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open menu"
            aria-expanded={drawerOpen}
            aria-controls="app-sidebar"
          >
            <Menu size={22} />
          </button>
          <Brand />
          <GlobalSearch />
          <NotificationBell />
        </header>
      )}

      {compact && drawerOpen && (
        <div
          className="drawer-backdrop"
          onClick={() => setDrawerOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        id="app-sidebar"
        className={`sidebar${drawerOpen ? ' open' : ''}`}
        aria-label="Main navigation"
        {...(compact && !drawerOpen ? { inert: '' } : {})}
      >
        <div className="sidebar-top">
          <div className="sidebar-brand">
            <Brand />
            {compact && (
              <button
                type="button"
                className="icon-btn"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close menu"
              >
                <X size={20} />
              </button>
            )}
          </div>
        </div>

        <nav className="sidebar-nav">
          {sections.map((section) => (
            <div key={section.title} className="nav-section">
              <div className="nav-section-title">{section.title}</div>
              {section.links.map(({ to, label, icon: Icon, end }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  className={({ isActive }) =>
                    `nav-link${isActive ? ' active' : ''}`
                  }
                >
                  <Icon size={17} aria-hidden="true" />
                  {label}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        {user && (
          <div className="sidebar-foot">
            <div className="sidebar-user-row">
              <div className="user-chip">
                <span className="avatar" aria-hidden="true">
                  {initials(user.name)}
                </span>
                <div className="user-chip-text">
                  <div className="user-chip-name">{user.name}</div>
                  <div className="user-chip-meta">
                    {user.role?.name}
                    {user.department?.name ? ` · ${user.department.name}` : ''}
                  </div>
                </div>
              </div>
              {!compact && <NotificationBell />}
            </div>
            <ThemeToggle />
            <div className="sidebar-actions">
              <button
                type="button"
                onClick={handleLogout}
                className="btn btn-sm"
              >
                <LogOut size={14} />
                Log out
              </button>
            </div>
          </div>
        )}
      </aside>

      <main className="main" id="main">
        {!compact && (
          <header className="app-topbar">
            <GlobalSearch />
            <div className="app-topbar-actions">
              {user?.role?.name && (
                <span className="app-role-badge">
                  {{
                    admin: 'Admin',
                    department_manager: 'Admin',
                    employee: 'Employee',
                  }[user.role.name] || user.role.name.replaceAll('_', ' ')}
                </span>
              )}
              {canCreateTeamTask && (
                <Link to="/tasks?create=1" className="btn btn-primary">
                  <Plus size={14} />
                  New task
                </Link>
              )}
              {hasRole('admin') && (
                <Link to="/clients?create=1" className="btn app-create-client">
                  <Plus size={14} />
                  Add client
                </Link>
              )}
            </div>
          </header>
        )}
        <div className="main-inner">
          {/* Ignore one-shot create flags so clearing one does not unmount its form. */}
          <ErrorBoundary key={pageResetKey}>
            <Outlet />
          </ErrorBoundary>
        </div>
      </main>
    </div>
  );
}
