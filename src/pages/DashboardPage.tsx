import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircleIcon,
  CalendarIcon,
  CheckCircleIcon,
  ClockIcon,
  MapPinIcon,
  QrCodeIcon,
  SearchIcon,
  UserCheckIcon,
  UsersIcon,
} from '../components/ui/Icons';
import { APP_BRANDING } from '../config/eventConfig';
import { useEventData } from '../context/EventDataContext';
import { formatIST } from '../services/checkInService';

export default function DashboardPage() {
  const {
    eventConfig,
    participants,
    stats,
    isLoading,
    lastSyncedAt,
    connectionStatus,
  } = useEventData();
  const navigate = useNavigate();
  const [quickQuery, setQuickQuery] = useState('');

  const recentCheckIns = useMemo(() => {
    return participants
      .filter((p) => p.checkInStatus === 'checked_in' && p.checkInTime)
      .sort((a, b) => (b.checkInTime ?? '').localeCompare(a.checkInTime ?? ''))
      .slice(0, 6);
  }, [participants]);

  const quickMatches = useMemo(() => {
    const q = quickQuery.trim().toLowerCase();
    if (!q) return [];
    return participants
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.rollNumber.toLowerCase().includes(q) ||
          p.registrationId.toLowerCase().includes(q) ||
          p.email.toLowerCase().includes(q),
      )
      .slice(0, 5);
  }, [participants, quickQuery]);

  const handleQuickSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = quickQuery.trim();
    navigate(q ? `/participants?q=${encodeURIComponent(q)}` : '/participants');
  };

  return (
    <div className="page-stack">
      {/* Top Event Header */}
      <section className="md3-card dash-hero-card">
        <div className="dash-hero-top">
          <div>
            <span className="dash-org-pill">{APP_BRANDING.organizationName}</span>
            <h2 className="dash-event-title">{eventConfig.eventName}</h2>
            <p className="dash-subtitle">Event Check-in Dashboard</p>
          </div>

          <div className="dash-hero-actions">
            <Link to="/check-in?mode=qr" className="md3-btn md3-btn-primary">
              <QrCodeIcon size={18} />
              <span>Scan QR Code</span>
            </Link>
            <Link to="/check-in?mode=manual" className="md3-btn md3-btn-outlined">
              <UserCheckIcon size={18} />
              <span>Manual Check-in</span>
            </Link>
            <Link to="/participants" className="md3-btn md3-btn-tonal">
              <UsersIcon size={18} />
              <span>View Participants</span>
            </Link>
          </div>
        </div>

        <div className="dash-meta-row">
          <span className="dash-meta-item">
            <CalendarIcon size={15} />
            <span>
              {eventConfig.eventDate
                ? `${eventConfig.eventDate}${eventConfig.eventTime ? ` · ${eventConfig.eventTime}` : ''}`
                : 'Event schedule pending configuration'}
            </span>
          </span>
          <span className="dash-meta-item">
            <MapPinIcon size={15} />
            <span>{eventConfig.venue || 'Venue pending configuration'}</span>
          </span>
          <span className="dash-meta-item">
            <ClockIcon size={15} />
            <span>
              Last sync: {lastSyncedAt ? formatIST(lastSyncedAt) : 'Not synced yet'}
            </span>
          </span>
        </div>
      </section>

      {/* Configuration / Error Banner */}
      {connectionStatus === 'unconfigured' && (
        <div className="md3-alert md3-alert-info" role="status">
          <AlertCircleIcon size={18} />
          <div className="alert-flex-row">
            <div>
              <strong>Registration data source not connected yet</strong>
              <p>
                Configure your Firebase project or Google Sheets endpoint and Event ID in{' '}
                <Link to="/settings" className="inline-link">
                  Settings
                </Link>{' '}
                or <code>.env</code> to load live participants.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Dynamic Statistics Cards */}
      <section className="stats-grid" aria-label="Attendance statistics">
        {isLoading ? (
          Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="md3-card stat-card">
              <div className="skeleton skeleton-line w-40" />
              <div className="skeleton skeleton-num" />
              <div className="skeleton skeleton-line w-60" />
            </div>
          ))
        ) : (
          <>
            <article className="md3-card stat-card">
              <div className="stat-card-header">
                <span className="stat-label">Total Registered</span>
                <span className="stat-icon stat-icon-blue">
                  <UsersIcon size={18} />
                </span>
              </div>
              <p className="stat-value">{stats.totalRegistered}</p>
              <span className="stat-caption">
                {eventConfig.registrationCapacity
                  ? `Capacity: ${eventConfig.registrationCapacity}`
                  : 'Authorized event registrations'}
              </span>
            </article>

            <article className="md3-card stat-card">
              <div className="stat-card-header">
                <span className="stat-label">Checked In</span>
                <span className="stat-icon stat-icon-green">
                  <CheckCircleIcon size={18} />
                </span>
              </div>
              <p className="stat-value">{stats.checkedIn}</p>
              <span className="stat-caption">Confirmed attendance</span>
            </article>

            <article className="md3-card stat-card">
              <div className="stat-card-header">
                <span className="stat-label">Pending Check-ins</span>
                <span className="stat-icon stat-icon-yellow">
                  <ClockIcon size={18} />
                </span>
              </div>
              <p className="stat-value">{stats.pendingCheckIns}</p>
              <span className="stat-caption">Awaiting arrival</span>
            </article>

            <article className="md3-card stat-card">
              <div className="stat-card-header">
                <span className="stat-label">Attendance Percentage</span>
                <span className="stat-icon stat-icon-red">
                  <UserCheckIcon size={18} />
                </span>
              </div>
              <p className="stat-value">{stats.attendancePercentage}%</p>
              <span className="stat-caption">
                {stats.totalRegistered === 0
                  ? 'No registrations yet'
                  : `${stats.checkedIn} of ${stats.totalRegistered} checked in`}
              </span>
            </article>
          </>
        )}
      </section>

      {/* Attendance Progress Bar */}
      <section className="md3-card progress-card">
        <div className="progress-card-header">
          <div>
            <h3 className="card-section-title">Overall Check-in Progress</h3>
            <p className="card-section-sub">
              Real-time synchronization across all active GDG VITB check-in desks
            </p>
          </div>
          <span className="progress-percent-badge">{stats.attendancePercentage}%</span>
        </div>
        <div
          className="md3-progress-track"
          role="progressbar"
          aria-valuenow={stats.attendancePercentage}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className="md3-progress-fill"
            style={{ width: `${Math.min(100, stats.attendancePercentage)}%` }}
          />
        </div>
      </section>

      {/* Quick Search & Recent Check-ins */}
      <div className="dash-split-grid">
        <section className="md3-card">
          <h3 className="card-section-title">Quick Participant Search</h3>
          <p className="card-section-sub">
            Look up by name, roll number, registration ID, or email
          </p>

          <form onSubmit={handleQuickSearchSubmit} className="quick-search-form">
            <div className="md3-input-wrap">
              <SearchIcon size={18} className="md3-input-icon" />
              <input
                type="search"
                className="md3-input has-icon"
                placeholder="Search participant..."
                value={quickQuery}
                onChange={(e) => setQuickQuery(e.target.value)}
                aria-label="Quick participant search"
              />
            </div>
            <button type="submit" className="md3-btn md3-btn-primary">
              Search
            </button>
          </form>

          {quickQuery.trim() && (
            <div className="quick-results-list">
              {quickMatches.length === 0 ? (
                <p className="empty-inline-text">No matching participants found.</p>
              ) : (
                quickMatches.map((p) => (
                  <div key={p.registrationId} className="quick-result-row">
                    <div>
                      <strong>{p.name}</strong>
                      <span>
                        {p.rollNumber || p.registrationId}
                        {p.department ? ` · ${p.department}` : ''}
                      </span>
                    </div>
                    <div className="quick-result-actions">
                      <span
                        className={`status-chip ${p.checkInStatus === 'checked_in' ? 'chip-green' : 'chip-yellow'}`}
                      >
                        {p.checkInStatus === 'checked_in' ? 'Checked In' : 'Pending'}
                      </span>
                      <button
                        type="button"
                        className="md3-btn md3-btn-outlined md3-btn-sm"
                        onClick={() =>
                          navigate(`/check-in?mode=manual&q=${encodeURIComponent(p.registrationId)}`)
                        }
                      >
                        Open
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </section>

        <section className="md3-card">
          <div className="card-header-between">
            <div>
              <h3 className="card-section-title">Recent Check-ins</h3>
              <p className="card-section-sub">Latest confirmed attendees (IST)</p>
            </div>
            <Link to="/attendance" className="inline-link">
              View all
            </Link>
          </div>

          {recentCheckIns.length === 0 ? (
            <div className="empty-state-compact">
              <CheckCircleIcon size={28} />
              <p>No check-ins recorded yet</p>
              <span>Confirmed participant check-ins will appear here in real time.</span>
            </div>
          ) : (
            <ul className="recent-list">
              {recentCheckIns.map((p) => (
                <li key={p.registrationId} className="recent-item">
                  <div>
                    <strong>{p.name}</strong>
                    <span>
                      {p.rollNumber || p.registrationId}
                      {p.checkedInByName ? ` · Checked in by ${p.checkedInByName}` : ''}
                    </span>
                  </div>
                  <time className="recent-time">{formatIST(p.checkInTime)}</time>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
