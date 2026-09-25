import { useState, useEffect, useCallback } from 'react';
import { setVerificationStatus, sendQREmailSingle, resetQRStatus } from '../services/googleAppsScript';
import { getAllEventsFromFirestore } from '../services/firestoreEventService';
import type { EventConfig } from '../types/event';
import './Registrations.css';

/* ===== Types ===== */
interface Member {
  name: string;
  email: string;
  phone: string;
  branch: string;
  section: string;
  isLeader: boolean;
}

interface Registration {
  serialNo: number;
  timestamp: string;
  registrationId: string;
  ticketNumber: string;
  teamName: string;
  eventName: string;
  teamSize: number;
  members: Member[];
  registeredBy: string;
  isVerified: boolean;
  attendance?: string;
  qrCodeUrl?: string;
  qrEmailSent?: boolean;
  formData?: Record<string, any>;
  pitchDetails?: Record<string, any>;
}

interface RegistrationsProps {
  onBack: () => void;
  /** Increment to force a data refresh from parent */
  refreshKey?: number;
}

/* ===== Constants ===== */
const REFRESH_INTERVAL_MS = 30_000; // Auto-refresh every 30 seconds

const SHARKZ_EVENT: EventConfig = {
  id: 'sharkz-2026',
  eventId: 'sharkz-2026',
  eventName: 'SharkZ',
  eventDescription: 'Turn ideas into reality at CSBS SharkZ 2026',
  totalSlots: 50,
  teamSize: 4,
  registrationOpen: true,
  isActive: true,
  spreadsheetId: '1-SiRyWfFxQATg6mqPzzjuhlFlln9oyAxTCe5ITc52p8',
  createdAt: '2026-09-25T00:00:00.000Z',
};

/* ===== Helper ===== */
const getGASUrl = (): string => {
  const url =
    import.meta.env.VITE_ADMIN_AUTH_GAS_URL ||
    import.meta.env.VITE_GOOGLE_APPS_SCRIPT_URL;
  if (!url) throw new Error('Google Apps Script URL not configured');
  return url;
};

/** Check whether a registration row contains meaningful data */
const hasData = (reg: Registration): boolean => {
  // Must have at least a registration ID or a member with a non‑empty name
  if (reg.registrationId?.trim()) return true;
  if (reg.ticketNumber?.trim()) return true;
  if (reg.members?.some((m) => m.name?.trim() || m.email?.trim())) return true;
  return false;
};

const fetchRegistrations = async (eventId?: string, spreadsheetId?: string, eventName?: string): Promise<Registration[]> => {
  const url = getGASUrl();
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain' },
    body: JSON.stringify({ action: 'GET_REGISTRATIONS', eventId, spreadsheetId, eventName }),
    redirect: 'follow',
  });
  const text = await response.text();
  let result: any;
  try {
    result = JSON.parse(text);
  } catch {
    if (text.includes('<!DOCTYPE') || text.includes('<html')) {
      throw new Error(
        'Google Apps Script returned an HTML page. Please verify that "Execute as" is set to "Me" and "Who has access" is set to "Anyone" in your Google Apps Script Deployment settings.'
      );
    }
    throw new Error('Invalid response received from Google Apps Script.');
  }

  if (result.status !== 'success') {
    throw new Error(result.message || 'Failed to fetch registrations');
  }
  const raw = Array.isArray(result.data) ? result.data : [];
  // Filter out rows that have no meaningful data (e.g. cleared spreadsheet rows)
  return raw.filter(hasData);
};

/* ===== Component ===== */
export default function Registrations({ onBack, refreshKey = 0 }: RegistrationsProps) {
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [events, setEvents] = useState<EventConfig[]>([SHARKZ_EVENT]);
  const [selectedEventId, setSelectedEventId] = useState<string>('sharkz-2026');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [togglingTicket, setTogglingTicket] = useState<string | null>(null);
  const [qrSendingTicket, setQrSendingTicket] = useState<string | null>(null);
  const [qrSendResult, setQrSendResult] = useState<{ ticket: string; type: 'success' | 'error'; msg: string } | null>(null);

  // Fetch available events on mount and merge with SHARKZ_EVENT
  useEffect(() => {
    getAllEventsFromFirestore().then((evtList) => {
      if (evtList && evtList.length > 0) {
        const hasSharkZ = evtList.some((e) => (e.eventId || e.id) === 'sharkz-2026');
        const merged = hasSharkZ ? evtList : [SHARKZ_EVENT, ...evtList];
        setEvents(merged);
        const active = merged.find((e) => (e.eventId || e.id) === 'sharkz-2026' || e.registrationOpen || e.isActive);
        if (active) {
          setSelectedEventId(active.eventId || active.id);
        }
      }
    }).catch(() => {
      // Keep default SHARKZ_EVENT
    });
  }, []);

  const selectedEvent = events.find((e) => (e.eventId || e.id) === selectedEventId) || SHARKZ_EVENT;

  const loadData = useCallback(async (isRefresh = false) => {
    try {
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);
      const data = await fetchRegistrations(
        selectedEvent?.eventId || selectedEvent?.id || selectedEventId || 'sharkz-2026',
        selectedEvent?.spreadsheetId || '1-SiRyWfFxQATg6mqPzzjuhlFlln9oyAxTCe5ITc52p8',
        selectedEvent?.eventName || 'SharkZ'
      );
      setRegistrations(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [selectedEvent, selectedEventId]);

  // Initial load + auto-refresh polling + parent-triggered refresh
  useEffect(() => {
    loadData();

    const interval = setInterval(() => {
      loadData(true);
    }, REFRESH_INTERVAL_MS);

    return () => clearInterval(interval);
  }, [loadData, refreshKey, selectedEventId]);

  /* --- Back button header (always shown) --- */
  const headerBar = (
    <div className="reg-toolbar">
      <button className="reg-back-btn" onClick={onBack}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="15 18 9 12 15 6" />
        </svg>
        Back to Dashboard
      </button>
      <div className="reg-toolbar-right">
        {refreshing && <span className="reg-refresh-indicator" />}
        <button
          className="reg-refresh-btn"
          onClick={async () => {
            if (!window.confirm('Reset QR status to Pending for all teams in this sheet?')) return;
            try {
              setRefreshing(true);
              await resetQRStatus(
                selectedEvent?.eventId || selectedEvent?.id || selectedEventId,
                selectedEvent?.spreadsheetId
              );
              await loadData(true);
            } catch (e) {
              // ignore
            } finally {
              setRefreshing(false);
            }
          }}
          disabled={refreshing}
          title="Reset QR status back to Pending for testing"
        >
          Reset to Pending
        </button>
        <button
          className="reg-refresh-btn"
          onClick={() => loadData(true)}
          disabled={refreshing}
          title="Refresh registrations"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className={refreshing ? 'reg-refresh-spinning' : ''}>
            <polyline points="23 4 23 10 17 10" />
            <polyline points="1 20 1 14 7 14" />
            <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
          </svg>
          Refresh
        </button>
      </div>
    </div>
  );

  /* --- Cards --- */
  const handleToggleVerification = async (ticket: string, currentlyVerified: boolean) => {
    setTogglingTicket(ticket);
    try {
      const result = await setVerificationStatus(
        ticket,
        !currentlyVerified,
        selectedEvent?.eventId || selectedEvent?.id || selectedEventId,
        selectedEvent?.spreadsheetId
      );
      if (result.status === 'success') {
        // Optimistic update for both verified and attendance
        setRegistrations((prev) =>
          prev.map((r) =>
            r.ticketNumber === ticket
              ? { ...r, isVerified: !currentlyVerified, attendance: !currentlyVerified ? 'Yes' : 'No' }
              : r,
          ),
        );
      }
    } catch {
      // Silently fail — next refresh will correct
    } finally {
      setTogglingTicket(null);
    }
  };

  const [qrSendingMember, setQrSendingMember] = useState<string | null>(null);

  const handleSendQRSingle = async (ticket: string, targetEmail?: string) => {
    if (targetEmail) {
      setQrSendingMember(`${ticket}::${targetEmail}`);
    } else {
      setQrSendingTicket(ticket);
    }
    setQrSendResult(null);
    try {
      const res = await sendQREmailSingle(
        ticket,
        true,
        selectedEvent?.eventId || selectedEvent?.id || selectedEventId,
        selectedEvent?.spreadsheetId,
        selectedEvent?.eventName,
        targetEmail
      );
      if (res.status === 'success') {
        setQrSendResult({ ticket, type: 'success', msg: res.message });
        // Optimistic update: mark QR as sent
        setRegistrations((prev) =>
          prev.map((r) =>
            r.ticketNumber === ticket
              ? { ...r, qrCodeUrl: 'sent', qrEmailSent: true }
              : r,
          ),
        );
      } else {
        setQrSendResult({ ticket, type: 'error', msg: res.message });
      }
    } catch (err) {
      setQrSendResult({ ticket, type: 'error', msg: err instanceof Error ? err.message : 'Failed to send.' });
    } finally {
      setQrSendingTicket(null);
      setQrSendingMember(null);
      setTimeout(() => setQrSendResult(null), 6000);
    }
  };

  /* --- Loading --- */
  if (loading && registrations.length === 0) {
    return (
      <div className="reg-section">
        {headerBar}
        <div className="reg-loading">
          <span className="reg-spinner" />
          <p>Loading registrations...</p>
        </div>
      </div>
    );
  }

  /* --- Error --- */
  if (error && registrations.length === 0) {
    return (
      <div className="reg-section">
        {headerBar}
        <div className="reg-error">
          <span className="reg-error-icon">⚠️</span>
          <p>{error}</p>
          <button className="reg-retry-btn" onClick={() => loadData()}>
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="reg-section">
      {headerBar}

      {events.length > 0 && (
        <div className="reg-event-selector-bar">
          <span className="reg-event-selector-label">Event Sheet:</span>
          <select
            className="reg-event-selector-select"
            value={selectedEventId}
            onChange={(e) => setSelectedEventId(e.target.value)}
          >
            {events.map((evt) => (
              <option key={evt.id || evt.eventId} value={evt.eventId || evt.id}>
                {evt.eventName} {evt.registrationOpen ? '🟢 (Active)' : '📁 (Past / Closed)'}
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="reg-section-header">
        <h2 className="reg-section-title">Registrations</h2>
        <div className="reg-header-badges">
          <span className="reg-count-badge">{registrations.length} Teams</span>
          <span className="reg-count-badge reg-verified-count">
            ✅ {registrations.filter((r) => r.isVerified).length} Verified
          </span>
          <span className="reg-count-badge reg-attended-count">
            🎟️ {registrations.filter((r) => r.attendance === 'Yes' || (r.isVerified && r.attendance !== 'No')).length} Attended
          </span>
          <span className="reg-count-badge reg-qr-sent-count">
            📧 {registrations.filter((r) => r.qrEmailSent).length} QR Sent
          </span>
        </div>
      </div>

      {registrations.length === 0 ? (
        <div className="reg-empty">
          <span className="reg-empty-icon">📋</span>
          <p>No registrations found for {selectedEvent?.eventName || 'this event'}</p>
          <span className="reg-empty-sub">
            Registrations will appear here once participants register.
          </span>
        </div>
      ) : (
        <div className="reg-grid">
          {registrations.map((reg) => (
            <div
              className={`reg-card ${reg.isVerified ? 'reg-card-verified' : 'reg-card-unverified'}`}
              key={reg.registrationId}
            >
              {/* --- Verification badge --- */}
              <div className={`reg-verify-strip ${reg.isVerified ? 'is-verified' : 'is-not-verified'}`}>
                <span className="reg-verify-icon">
                  {reg.isVerified ? (
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  ) : (
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                      <line x1="18" y1="6" x2="6" y2="18" />
                      <line x1="6" y1="6" x2="18" y2="18" />
                    </svg>
                  )}
                </span>
                <span className="reg-verify-text">
                  {reg.isVerified ? 'Verified' : 'Not Verified'}
                </span>

                {/* Attendance badge */}
                {(reg.attendance === 'Yes' || reg.isVerified) ? (
                  <span className="reg-attendance-badge yes" title="Attendance recorded as Yes in Google Spreadsheet">
                    ✅ Attendance: Yes
                  </span>
                ) : (
                  <span className="reg-attendance-badge no" title="Attendance recorded as No in Google Spreadsheet">
                    ⏳ Attendance: No
                  </span>
                )}

                {/* QR Sent indicator */}
                {reg.qrEmailSent ? (
                  <span className="reg-qr-sent-badge" title="QR code email sent to all team members">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                    QR Sent
                  </span>
                ) : (
                  <span className="reg-qr-pending-badge" title="QR code email not yet sent">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="12" cy="12" r="10" />
                      <line x1="12" y1="8" x2="12" y2="12" />
                      <line x1="12" y1="16" x2="12.01" y2="16" />
                    </svg>
                    QR Pending
                  </span>
                )}

                <button
                  className={`reg-verify-toggle ${reg.isVerified ? 'btn-unverify' : 'btn-verify'}`}
                  onClick={() => handleToggleVerification(reg.ticketNumber, reg.isVerified)}
                  disabled={togglingTicket === reg.ticketNumber}
                  title={reg.isVerified ? 'Mark as unverified and attendance No' : 'Mark as verified and attendance Yes'}
                >
                  {togglingTicket === reg.ticketNumber
                    ? '...'
                    : reg.isVerified
                      ? 'Unverify'
                      : 'Verify'}
                </button>
              </div>

              {/* --- Top section --- */}
              <div className="reg-card-top">
                <div className="reg-card-row">
                  <h3 className="reg-team-name">
                    {reg.teamName || 'Solo Registration'}
                  </h3>
                  <span className="reg-size-badge">
                    {reg.teamSize} {reg.teamSize === 1 ? 'Member' : 'Members'}
                  </span>
                </div>

                <span className="reg-event-name">{reg.eventName}</span>

                <div className="reg-meta">
                  <div className="reg-meta-item">
                    <span className="reg-meta-label">Registration ID</span>
                    <span className="reg-meta-value reg-id-value">
                      {reg.registrationId}
                    </span>
                  </div>
                  <div className="reg-meta-item">
                    <span className="reg-meta-label">Ticket</span>
                    <span className="reg-meta-value reg-ticket-value">
                      {reg.ticketNumber}
                    </span>
                  </div>
                  <div className="reg-meta-item">
                    <span className="reg-meta-label">Registered</span>
                    <span className="reg-meta-value">{reg.timestamp}</span>
                  </div>
                </div>
              </div>

              {/* --- Divider --- */}
              <div className="reg-card-divider" />

              {/* --- Members section --- */}
              <div className="reg-card-members">
                <div className="reg-members-header-row">
                  <h4 className="reg-members-title">Team Members</h4>
                  <span className="reg-members-subtitle">Click Resend to send to an individual member</span>
                </div>
                <div className="reg-members-list">
                  {reg.members.map((member, idx) => {
                    const isMemberSending = qrSendingMember === `${reg.ticketNumber}::${member.email}`;
                    return (
                      <div className="reg-member-row" key={idx}>
                        <div className="reg-member-num">
                          <span>{idx + 1}</span>
                        </div>
                        <div className="reg-member-info">
                          <div className="reg-member-name-line">
                            <span className="reg-member-name">{member.name}</span>
                            {member.isLeader && (
                              <span className="reg-leader-tag">Leader</span>
                            )}
                          </div>
                          <div className="reg-member-details">
                            <span className="reg-member-detail">
                              📧 {member.email}
                            </span>
                            {member.phone && (
                              <span className="reg-member-detail">
                                📱 {member.phone}
                              </span>
                            )}
                            {member.branch && (
                              <span className="reg-member-detail">
                                🎓 {member.branch}
                                {member.section ? ` - ${member.section}` : ''}
                              </span>
                            )}
                          </div>
                        </div>
                        {member.email && (
                          <button
                            className="reg-member-resend-btn"
                            onClick={() => handleSendQRSingle(reg.ticketNumber, member.email)}
                            disabled={isMemberSending || qrSendingTicket === reg.ticketNumber}
                            title={`Send / Resend QR Pass specifically to ${member.name} (${member.email})`}
                          >
                            {isMemberSending ? (
                              <span className="reg-member-spinner" />
                            ) : (
                              <>
                                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                  <path d="M22 2 11 13" />
                                  <path d="M22 2 15 22 11 13 2 9 22 2z" />
                                </svg>
                                {reg.qrEmailSent ? 'Resend QR' : 'Send QR'}
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* --- Startup Pitch Details --- */}
              {reg.formData && (reg.formData.problemStatement || reg.formData.businessModel) && (
                <div className="reg-card-members" style={{ marginTop: '1rem', paddingTop: '0.75rem', borderTop: '1px dashed #cbd5e1' }}>
                  <h4 className="reg-members-title" style={{ color: 'var(--primary, #2e3190)' }}>💡 Startup Pitch Details</h4>
                  <div style={{ display: 'grid', gap: '0.4rem', fontSize: '0.85rem', color: '#4b5563' }}>
                    {reg.formData.problemStatement && (
                      <div><strong>Problem:</strong> {reg.formData.problemStatement}</div>
                    )}
                    {reg.formData.proposedSolution && (
                      <div><strong>Solution:</strong> {reg.formData.proposedSolution}</div>
                    )}
                    {reg.formData.targetUsers && (
                      <div><strong>Target Users:</strong> {reg.formData.targetUsers}</div>
                    )}
                    {reg.formData.businessModel && (
                      <div><strong>Business Model:</strong> {reg.formData.businessModel}</div>
                    )}
                    {reg.formData.revenueModel && (
                      <div><strong>Revenue Model:</strong> {reg.formData.revenueModel}</div>
                    )}
                    {reg.formData.marketPotential && (
                      <div><strong>Market Potential:</strong> {reg.formData.marketPotential}</div>
                    )}
                    {reg.formData.scalability && (
                      <div><strong>Scalability:</strong> {reg.formData.scalability}</div>
                    )}
                    <div style={{ color: '#16a34a', fontWeight: 600, marginTop: '0.25rem' }}>
                      ✅ Functional Prototype Confirmed for 26 Sept 2026
                    </div>
                  </div>
                </div>
              )}

              {/* --- Card Actions Footer --- */}
              <div className="reg-card-actions">
                <button
                  className={`reg-action-btn reg-action-qr ${reg.qrEmailSent ? 'is-resend' : ''}`}
                  onClick={() => handleSendQRSingle(reg.ticketNumber)}
                  disabled={qrSendingTicket === reg.ticketNumber || !!qrSendingMember}
                  title={reg.qrEmailSent ? "Resend QR pass email to all members of this team" : "Send QR pass email to all members of this team"}
                >
                  {qrSendingTicket === reg.ticketNumber ? (
                    <><span className="reg-action-spinner" /> Sending to All Members...</>
                  ) : (
                    <>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <rect width="20" height="16" x="2" y="4" rx="2"/>
                        <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>
                      </svg>
                      {reg.qrEmailSent ? '🔄 Resend QR to All Members' : '📧 Send QR to All Members'}
                    </>
                  )}
                </button>
              </div>

              {/* Per-card QR send result */}
              {qrSendResult && qrSendResult.ticket === reg.ticketNumber && (
                <div className={`reg-card-qr-result ${qrSendResult.type}`}>
                  {qrSendResult.type === 'success' ? '✅' : '❌'} {qrSendResult.msg}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
