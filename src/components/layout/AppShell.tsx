import { useState, type ReactNode } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { APP_BRANDING } from '../../config/eventConfig';
import { useAuth } from '../../context/AuthContext';
import { useEventData } from '../../context/EventDataContext';
import { formatIST } from '../../services/checkInService';
import {
  AlertCircleIcon,
  ClipboardCheckIcon,
  DashboardIcon,
  GdgMark,
  LogOutIcon,
  MenuIcon,
  QrCodeIcon,
  RefreshIcon,
  SettingsIcon,
  UserIcon,
  UsersIcon,
} from '../ui/Icons';

interface AppShellProps {
  children: ReactNode;
}

const ROUTE_TITLES: Record<string, string> = {
  '/dashboard': 'Dashboard',
  '/participants': 'Participants',
  '/check-in': 'Check-in',
  '/attendance': 'Attendance',
  '/settings': 'Settings & Profile',
};

export default function AppShell({ children }: AppShellProps) {
  const { user, isSuperAdmin, logout } = useAuth();
  const {
    eventConfig,
    connectionStatus,
    lastSyncedAt,
    isSyncing,
    dataError,
    refreshData,
  } = useEventData();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  const pageTitle = ROUTE_TITLES[location.pathname] ?? APP_BRANDING.applicationName;

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const renderBrandLogo = (size = 34) => {
    if (eventConfig.eventLogo) {
      return (
        <img
          src={eventConfig.eventLogo}
          alt={APP_BRANDING.organizationName}
          className="shell-custom-logo"
          style={{ width: size, height: size }}
        />
      );
    }
    return <GdgMark size={size} />;
  };

  const connectionLabel =
    connectionStatus === 'connected'
      ? 'Live Synced'
      : connectionStatus === 'syncing'
        ? 'Syncing...'
        : connectionStatus === 'offline'
          ? 'Offline'
          : connectionStatus === 'error'
            ? 'Sync Error'
            : 'Source Not Configured';

  return (
    <div className={`app-shell ${sidebarCollapsed ? 'sidebar-collapsed' : ''}`}>
      {/* Desktop Collapsible Sidebar */}
      <aside className="shell-sidebar" aria-label="Primary navigation">
        <div className="shell-sidebar-top">
          <div className="shell-brand">
            {renderBrandLogo(36)}
            {!sidebarCollapsed && (
              <div className="shell-brand-text">
                <span className="shell-brand-org">{APP_BRANDING.organizationName}</span>
                <span className="shell-brand-app">Event Check-in</span>
              </div>
            )}
          </div>
          <button
            type="button"
            className="shell-collapse-btn"
            onClick={() => setSidebarCollapsed((c) => !c)}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            <MenuIcon size={18} />
          </button>
        </div>

        {!sidebarCollapsed && (
          <div className="shell-event-chip">
            <span className="shell-event-chip-label">Active Event</span>
            <strong className="shell-event-chip-name">{eventConfig.eventName}</strong>
          </div>
        )}

        <nav className="shell-nav">
          <NavLink
            to="/dashboard"
            className={({ isActive }) => `shell-nav-item ${isActive ? 'active' : ''}`}
          >
            <DashboardIcon size={20} />
            {!sidebarCollapsed && <span>Dashboard</span>}
          </NavLink>
          <NavLink
            to="/participants"
            className={({ isActive }) => `shell-nav-item ${isActive ? 'active' : ''}`}
          >
            <UsersIcon size={20} />
            {!sidebarCollapsed && <span>Participants</span>}
          </NavLink>
          <NavLink
            to="/check-in"
            className={({ isActive }) => `shell-nav-item ${isActive ? 'active' : ''}`}
          >
            <QrCodeIcon size={20} />
            {!sidebarCollapsed && <span>Check-in</span>}
          </NavLink>
          <NavLink
            to="/attendance"
            className={({ isActive }) => `shell-nav-item ${isActive ? 'active' : ''}`}
          >
            <ClipboardCheckIcon size={20} />
            {!sidebarCollapsed && <span>Attendance</span>}
          </NavLink>
          <NavLink
            to="/settings"
            className={({ isActive }) => `shell-nav-item ${isActive ? 'active' : ''}`}
          >
            <SettingsIcon size={20} />
            {!sidebarCollapsed && <span>Settings</span>}
          </NavLink>
        </nav>

        <div className="shell-sidebar-footer">
          {!sidebarCollapsed && user && (
            <div className="shell-user-card">
              <div className="shell-user-avatar">
                {user.photoURL ? (
                  <img src={user.photoURL} alt={user.displayName || user.email} />
                ) : (
                  <span>{(user.displayName || user.email || 'A').charAt(0).toUpperCase()}</span>
                )}
              </div>
              <div className="shell-user-meta">
                <span className="shell-user-name">{user.displayName}</span>
                <span className="shell-user-role">
                  {isSuperAdmin ? 'Super Admin' : 'GDG Member'}
                </span>
              </div>
            </div>
          )}
          <button
            type="button"
            className="shell-logout-btn"
            onClick={handleLogout}
            title="Sign out"
          >
            <LogOutIcon size={18} />
            {!sidebarCollapsed && <span>Sign out</span>}
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="shell-main-column">
        <header className="shell-topbar">
          <div className="shell-topbar-left">
            <div className="shell-mobile-brand">{renderBrandLogo(30)}</div>
            <div>
              <h1 className="shell-page-title">{pageTitle}</h1>
              <p className="shell-page-subtitle">
                {APP_BRANDING.organizationName} · {eventConfig.eventName}
              </p>
            </div>
          </div>

          <div className="shell-topbar-right">
            <div
              className={`shell-status-pill status-${connectionStatus}`}
              title={lastSyncedAt ? `Last synced: ${formatIST(lastSyncedAt)}` : 'Not synced yet'}
            >
              <span className="shell-status-dot" />
              <span className="shell-status-text">{connectionLabel}</span>
            </div>

            <button
              type="button"
              className="md3-icon-btn"
              onClick={refreshData}
              disabled={isSyncing}
              title="Refresh data"
              aria-label="Refresh participant data"
            >
              <RefreshIcon size={18} className={isSyncing ? 'spin' : ''} />
            </button>
          </div>
        </header>

        <main className="shell-content">
          {dataError && (
            <div
              className="md3-alert md3-alert-error"
              role="alert"
              style={{ marginBottom: 16 }}
            >
              <AlertCircleIcon size={18} />
              <div className="alert-flex-row">
                <div>
                  <strong>Synchronization Error</strong>
                  <p>{dataError}</p>
                </div>
                <button
                  type="button"
                  className="md3-btn md3-btn-outlined md3-btn-sm"
                  onClick={refreshData}
                  disabled={isSyncing}
                >
                  <RefreshIcon size={14} />
                  <span>Retry</span>
                </button>
              </div>
            </div>
          )}
          {children}
        </main>

        <footer className="shell-footer">
          <span>{APP_BRANDING.copyrightText}</span>
          <span>
            {APP_BRANDING.fullOrganizationName} · {APP_BRANDING.universityName}
          </span>
        </footer>
      </div>

      {/* Mobile Bottom Navigation (5 items) */}
      <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
        <NavLink
          to="/dashboard"
          className={({ isActive }) => `mobile-nav-item ${isActive ? 'active' : ''}`}
        >
          <DashboardIcon size={20} />
          <span>Dashboard</span>
        </NavLink>
        <NavLink
          to="/participants"
          className={({ isActive }) => `mobile-nav-item ${isActive ? 'active' : ''}`}
        >
          <UsersIcon size={20} />
          <span>Participants</span>
        </NavLink>
        <NavLink
          to="/check-in"
          className={({ isActive }) => `mobile-nav-item mobile-nav-qr ${isActive ? 'active' : ''}`}
        >
          <span className="mobile-qr-fab">
            <QrCodeIcon size={22} />
          </span>
          <span>Scan QR</span>
        </NavLink>
        <NavLink
          to="/attendance"
          className={({ isActive }) => `mobile-nav-item ${isActive ? 'active' : ''}`}
        >
          <ClipboardCheckIcon size={20} />
          <span>Attendance</span>
        </NavLink>
        <NavLink
          to="/settings"
          className={({ isActive }) => `mobile-nav-item ${isActive ? 'active' : ''}`}
        >
          <UserIcon size={20} />
          <span>Profile</span>
        </NavLink>
      </nav>
    </div>
  );
}
