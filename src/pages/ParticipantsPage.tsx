import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import {
  CheckCircleIcon,
  MailIcon,
  RefreshIcon,
  SearchIcon,
  SendIcon,
  UsersIcon,
} from '../components/ui/Icons';
import { useAuth } from '../context/AuthContext';
import { useEventData } from '../context/EventDataContext';
import { useToast } from '../context/ToastContext';
import {
  formatIST,
  toggleParticipantVerification,
} from '../services/checkInService';
import { filterAndSortParticipants } from '../services/participantService';
import {
  sendEventTicketsBatch,
  sendTicketToParticipant,
} from '../services/ticketService';
import type {
  ParticipantFilter,
  ParticipantRecord,
  ParticipantSortField,
} from '../types/participant';

const PAGE_SIZE = 12;

export default function ParticipantsPage() {
  const { user, isSuperAdmin } = useAuth();
  const { eventConfig, participants, isLoading, isSyncing, refreshData } = useEventData();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [filter, setFilter] = useState<ParticipantFilter>({
    search: searchParams.get('q') ?? '',
    department: '',
    academicYear: '',
    status: 'all',
    sortBy: 'serialNumber',
    sortDir: 'asc',
  });
  const [page, setPage] = useState(1);
  const [selectedParticipant, setSelectedParticipant] = useState<ParticipantRecord | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [sendingKey, setSendingKey] = useState<string | null>(null);
  const [confirmBatchMode, setConfirmBatchMode] = useState<'new' | 'all' | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  useEffect(() => {
    const q = searchParams.get('q');
    if (q !== null) {
      setFilter((prev) => ({ ...prev, search: q }));
      setPage(1);
    }
  }, [searchParams]);

  const departments = useMemo(
    () =>
      Array.from(new Set(participants.map((p) => p.department).filter(Boolean))).sort((a, b) =>
        a.localeCompare(b),
      ),
    [participants],
  );

  const academicYears = useMemo(
    () =>
      Array.from(new Set(participants.map((p) => p.academicYear).filter(Boolean))).sort((a, b) =>
        a.localeCompare(b),
      ),
    [participants],
  );

  const filteredList = useMemo(
    () => filterAndSortParticipants(participants, filter),
    [participants, filter],
  );

  const totalPages = Math.max(1, Math.ceil(filteredList.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageItems = filteredList.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const verifiedCount = useMemo(
    () => participants.filter((p) => p.checkInStatus === 'checked_in').length,
    [participants],
  );
  const missingTicketIdCount = useMemo(
    () => participants.filter((p) => !(p.ticketNumber || '').trim()).length,
    [participants],
  );

  const hasActiveFilters =
    Boolean(filter.search) ||
    Boolean(filter.department) ||
    Boolean(filter.academicYear) ||
    filter.status !== 'all';

  const clearFilters = () => {
    setFilter({
      search: '',
      department: '',
      academicYear: '',
      status: 'all',
      sortBy: 'serialNumber',
      sortDir: 'asc',
    });
    setPage(1);
  };

  const handleToggleVerify = async (participant: ParticipantRecord) => {
    if (!user) return;
    if (!(participant.ticketNumber || '').trim()) {
      showToast({
        variant: 'error',
        title: 'Ticket ID Missing',
        description: 'Add a Ticket ID in the spreadsheet before verifying.',
      });
      return;
    }

    const nextVerified = participant.checkInStatus !== 'checked_in';
    if (!nextVerified && !isSuperAdmin) {
      showToast({
        variant: 'error',
        title: 'Super Admin Required',
        description: 'Only Super Admins can unverify an attended participant.',
      });
      return;
    }

    setTogglingId(participant.registrationId);
    try {
      await toggleParticipantVerification(participant, nextVerified, eventConfig, user);
      showToast({
        variant: nextVerified ? 'success' : 'info',
        title: nextVerified ? 'Verified & Attendance Recorded' : 'Marked Not Attended',
        description: `${participant.name} (${participant.ticketNumber}) updated in spreadsheet.`,
      });
      await refreshData();
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Update Failed',
        description: err instanceof Error ? err.message : 'Could not update verification status.',
      });
    } finally {
      setTogglingId(null);
    }
  };

  const handleSendSingleTicket = async (
    participant: ParticipantRecord,
    targetEmail?: string,
  ) => {
    const key = targetEmail
      ? `${participant.registrationId}::${targetEmail}`
      : participant.registrationId;
    setSendingKey(key);
    try {
      const result = await sendTicketToParticipant(participant, eventConfig, targetEmail);
      if (result.sent) {
        showToast({
          variant: 'success',
          title: 'Ticket Email Sent',
          description: result.message,
        });
        await refreshData();
      } else {
        showToast({
          variant: 'warning',
          title: 'Ticket Not Sent',
          description: result.message,
        });
      }
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Send Ticket Failed',
        description: err instanceof Error ? err.message : 'Unable to send ticket email.',
      });
    } finally {
      setSendingKey(null);
    }
  };

  const handleConfirmBatchTickets = async () => {
    if (!confirmBatchMode) return;
    setActionBusy(true);
    try {
      const result = await sendEventTicketsBatch(
        participants,
        eventConfig,
        confirmBatchMode === 'all',
      );
      showToast({
        variant: result.failed > 0 ? 'warning' : 'success',
        title: `Tickets Processed (${eventConfig.eventName})`,
        description: result.message,
      });
      await refreshData();
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Batch Send Failed',
        description: err instanceof Error ? err.message : 'Unable to send tickets.',
      });
    } finally {
      setActionBusy(false);
      setConfirmBatchMode(null);
    }
  };

  return (
    <div className="page-stack">
      {/* Send Ticket Emails Panel */}
      {isSuperAdmin && (
        <section className="md3-card qr-email-banner-card">
          <div>
            <h2 className="card-section-title">Send Ticket Emails — {eventConfig.eventName}</h2>
            <p className="card-section-sub">
              Send QR entry passes encoded with each participant&apos;s Ticket ID using your Apps
              Script mailer.
            </p>
          </div>
          <div className="qr-email-actions-row">
            <button
              type="button"
              className="md3-btn md3-btn-primary"
              disabled={participants.length === 0}
              onClick={() => setConfirmBatchMode('all')}
            >
              <MailIcon size={16} />
              <span>Send Tickets from Sheet</span>
            </button>
          </div>
        </section>
      )}

      {/* Search & Filter Toolbar */}
      <section className="md3-card filter-toolbar sticky-filter">
        <div className="filter-search-row">
          <div className="md3-input-wrap flex-1">
            <SearchIcon size={18} className="md3-input-icon" />
            <input
              type="search"
              className="md3-input has-icon"
              placeholder="Search by name, ticket ID, roll number, or email..."
              value={filter.search}
              onChange={(e) => {
                setFilter((prev) => ({ ...prev, search: e.target.value }));
                setPage(1);
              }}
              aria-label="Search participants"
            />
          </div>

          <div className="gdg-pill-tabs" role="group" aria-label="Status filter">
            <button
              type="button"
              className={`gdg-pill-tab ${filter.status === 'all' ? 'active' : ''}`}
              onClick={() => {
                setFilter((prev) => ({ ...prev, status: 'all' }));
                setPage(1);
              }}
            >
              All
            </button>
            <button
              type="button"
              className={`gdg-pill-tab ${filter.status === 'checked_in' ? 'active' : ''}`}
              onClick={() => {
                setFilter((prev) => ({ ...prev, status: 'checked_in' }));
                setPage(1);
              }}
            >
              Verified
            </button>
            <button
              type="button"
              className={`gdg-pill-tab ${filter.status === 'pending' ? 'active' : ''}`}
              onClick={() => {
                setFilter((prev) => ({ ...prev, status: 'pending' }));
                setPage(1);
              }}
            >
              Not Attended
            </button>
          </div>

          <button
            type="button"
            className="md3-btn md3-btn-green"
            onClick={() => navigate('/check-in?mode=qr')}
          >
            Scan QR
          </button>
          <button
            type="button"
            className="md3-btn md3-btn-outlined"
            onClick={refreshData}
            disabled={isSyncing}
          >
            <RefreshIcon size={16} className={isSyncing ? 'spin' : ''} />
            <span>Refresh</span>
          </button>
        </div>

        <div className="filter-controls-row">
          <select
            className="md3-select"
            value={filter.department}
            onChange={(e) => {
              setFilter((prev) => ({ ...prev, department: e.target.value }));
              setPage(1);
            }}
            aria-label="Filter by department"
          >
            <option value="">All Departments</option>
            {departments.map((dept) => (
              <option key={dept} value={dept}>
                {dept}
              </option>
            ))}
          </select>

          <select
            className="md3-select"
            value={filter.academicYear}
            onChange={(e) => {
              setFilter((prev) => ({ ...prev, academicYear: e.target.value }));
              setPage(1);
            }}
            aria-label="Filter by academic year"
          >
            <option value="">All Years</option>
            {academicYears.map((yr) => (
              <option key={yr} value={yr}>
                {yr}
              </option>
            ))}
          </select>

          <select
            className="md3-select"
            value={`${filter.sortBy}:${filter.sortDir}`}
            onChange={(e) => {
              const [sortBy, sortDir] = e.target.value.split(':') as [
                ParticipantSortField,
                'asc' | 'desc',
              ];
              setFilter((prev) => ({ ...prev, sortBy, sortDir }));
            }}
            aria-label="Sort participants"
          >
            <option value="serialNumber:asc">S.No (Ascending)</option>
            <option value="name:asc">Name (A → Z)</option>
            <option value="name:desc">Name (Z → A)</option>
            <option value="rollNumber:asc">Roll Number (Asc)</option>
            <option value="checkInTime:desc">Latest Checked In</option>
            <option value="registrationDate:desc">Latest Registered</option>
          </select>

          {hasActiveFilters && (
            <button type="button" className="md3-btn md3-btn-outlined" onClick={clearFilters}>
              Clear Filters
            </button>
          )}
        </div>
      </section>

      {/* Summary Badges */}
      <div className="reg-header-summary">
        <h2 className="card-section-title">
          Registrations ({filteredList.length} of {participants.length})
        </h2>
        <div className="reg-badges-row">
          <span className="status-chip chip-blue">{participants.length} Registered</span>
          <span className="status-chip chip-green">{verifiedCount} Verified</span>
          <span className="status-chip chip-green">{verifiedCount} Attended</span>
          {missingTicketIdCount > 0 && (
            <span className="status-chip chip-red">{missingTicketIdCount} Missing Ticket ID</span>
          )}
        </div>
      </div>

      {/* Registration Cards Grid */}
      {isLoading ? (
        <div className="reg-cards-grid">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="md3-card">
              <div className="skeleton skeleton-line w-40" />
              <div className="skeleton skeleton-line w-60" />
              <div className="skeleton skeleton-line w-30" />
            </div>
          ))}
        </div>
      ) : filteredList.length === 0 ? (
        <div className="md3-card empty-state-block">
          <UsersIcon size={36} />
          <h3>No registrations found</h3>
          <p>
            {participants.length === 0
              ? 'Ensure VITE_GOOGLE_APPS_SCRIPT_URL and VITE_GOOGLE_SHEET_URL are set in .env and reload.'
              : 'Try adjusting your search query or clearing active filters.'}
          </p>
          {hasActiveFilters && (
            <button type="button" className="md3-btn md3-btn-outlined" onClick={clearFilters}>
              Clear Filters
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="reg-cards-grid">
            {pageItems.map((reg) => {
              const isVerified = reg.checkInStatus === 'checked_in';
              const hasTicketId = Boolean((reg.ticketNumber || '').trim());
              const rowEventName = (reg.raw?.eventName as string) || eventConfig.eventName;
              const rowEventDate =
                (reg.raw?.eventDate as string) || eventConfig.eventDate || reg.registrationDate;

              const membersList =
                reg.members && reg.members.length > 0
                  ? reg.members
                  : [
                      {
                        name: reg.name,
                        email: reg.email,
                        phone: reg.mobileNumber,
                        branch: reg.department,
                        isLeader: true,
                      },
                    ];

              return (
                <article
                  key={reg.registrationId}
                  className={`reg-participant-card ${isVerified ? 'is-verified' : 'is-pending'}`}
                >
                  {/* Top Verification & Attendance Strip */}
                  <div className={`reg-card-strip ${isVerified ? 'is-verified' : 'is-pending'}`}>
                    <div className="reg-strip-badges">
                      <span className={`status-chip ${isVerified ? 'chip-green' : 'chip-red'}`}>
                        {isVerified ? 'VERIFIED' : 'NOT VERIFIED'}
                      </span>
                      <span className={`status-chip ${isVerified ? 'chip-green' : 'chip-yellow'}`}>
                        {isVerified ? 'ATTENDANCE: YES' : 'ATTENDANCE: NO'}
                      </span>
                      {!hasTicketId && (
                        <span className="status-chip chip-red">MISSING TICKET ID</span>
                      )}
                    </div>

                    <button
                      type="button"
                      className={`md3-btn md3-btn-sm ${isVerified ? 'md3-btn-outlined' : 'md3-btn-green'}`}
                      disabled={
                        !hasTicketId ||
                        togglingId === reg.registrationId ||
                        (isVerified && !isSuperAdmin)
                      }
                      onClick={() => handleToggleVerify(reg)}
                      title={
                        !hasTicketId
                          ? 'Ticket ID is required'
                          : isVerified
                            ? isSuperAdmin
                              ? 'Mark as unverified & not attended'
                              : 'Only Super Admin can unverify'
                            : 'Verify & mark attendance Yes in spreadsheet'
                      }
                    >
                      {togglingId === reg.registrationId
                        ? '...'
                        : isVerified
                          ? 'Unverify'
                          : 'Verify'}
                    </button>
                  </div>

                  {/* Card Main Body */}
                  <div className="reg-card-body">
                    <div className="reg-card-title-row">
                      <div>
                        <h3>{reg.teamName || reg.name}</h3>
                        <span className="reg-card-event-sub">{rowEventName}</span>
                      </div>
                      <span className="status-chip chip-blue">#{reg.serialNumber}</span>
                    </div>

                    <div className="reg-meta-grid">
                      <div className="reg-meta-item">
                        <span className="reg-meta-label">Ticket ID</span>
                        <span className="reg-meta-val">
                          {reg.ticketNumber || 'Missing Ticket ID'}
                        </span>
                      </div>
                      <div className="reg-meta-item">
                        <span className="reg-meta-label">Event Date</span>
                        <span className="reg-meta-val">{rowEventDate || '—'}</span>
                      </div>
                      <div className="reg-meta-item">
                        <span className="reg-meta-label">Email</span>
                        <span className="reg-meta-val">{reg.email || '—'}</span>
                      </div>
                      <div className="reg-meta-item">
                        <span className="reg-meta-label">Check-in Time</span>
                        <span className="reg-meta-val">
                          {reg.checkInTime ? formatIST(reg.checkInTime) : 'Not checked in'}
                        </span>
                      </div>
                    </div>

                    {/* Member(s) List */}
                    <div className="reg-members-box">
                      <span className="reg-members-heading">Attendee</span>
                      {membersList.map((member, idx) => {
                        const memberKey = `${reg.registrationId}::${member.email}`;
                        return (
                          <div key={member.email || idx} className="reg-member-row">
                            <div className="reg-member-left">
                              <span className="reg-member-index">{idx + 1}</span>
                              <div className="reg-member-info">
                                <strong>{member.name || reg.name}</strong>
                                <span>
                                  {[
                                    member.email,
                                    reg.rollNumber,
                                    member.phone || reg.mobileNumber,
                                    member.branch || reg.department,
                                  ]
                                    .filter(Boolean)
                                    .join(' · ') || 'No contact info'}
                                </span>
                              </div>
                            </div>

                            {member.email && (
                              <button
                                type="button"
                                className="md3-btn md3-btn-outlined md3-btn-sm"
                                disabled={
                                  !hasTicketId ||
                                  sendingKey === memberKey ||
                                  sendingKey === reg.registrationId
                                }
                                onClick={() => handleSendSingleTicket(reg, member.email)}
                              >
                                <SendIcon size={13} />
                                <span>
                                  {sendingKey === memberKey ? 'Sending...' : 'Send Email'}
                                </span>
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Card Footer */}
                  <div className="reg-card-footer">
                    <button
                      type="button"
                      className="md3-btn md3-btn-outlined md3-btn-sm"
                      onClick={() => setSelectedParticipant(reg)}
                    >
                      View Details
                    </button>

                    <button
                      type="button"
                      className="md3-btn md3-btn-primary md3-btn-sm"
                      disabled={!hasTicketId || !reg.email || sendingKey === reg.registrationId}
                      onClick={() => handleSendSingleTicket(reg)}
                    >
                      <MailIcon size={14} />
                      <span>
                        {sendingKey === reg.registrationId ? 'Sending...' : 'Send Email'}
                      </span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>

          {totalPages > 1 && (
            <div className="pagination-bar">
              <button
                type="button"
                className="md3-btn md3-btn-outlined md3-btn-sm"
                disabled={currentPage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </button>
              <span className="pagination-info">
                Page {currentPage} of {totalPages}
              </span>
              <button
                type="button"
                className="md3-btn md3-btn-outlined md3-btn-sm"
                disabled={currentPage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Next
              </button>
            </div>
          )}
        </>
      )}

      {/* Details Modal */}
      {selectedParticipant && (
        <div
          className="md3-dialog-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => setSelectedParticipant(null)}
        >
          <div className="md3-dialog-card md3-dialog-wide" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header-row">
              <div>
                <h3 className="md3-dialog-title">{selectedParticipant.name}</h3>
                <p className="md3-dialog-desc">
                  Ticket ID:{' '}
                  <code>{selectedParticipant.ticketNumber || 'Missing Ticket ID'}</code>
                </p>
              </div>
              <span
                className={`status-chip ${selectedParticipant.checkInStatus === 'checked_in' ? 'chip-green' : 'chip-yellow'}`}
              >
                {selectedParticipant.checkInStatus === 'checked_in'
                  ? 'Verified · Attended'
                  : 'Not Attended'}
              </span>
            </div>

            <dl className="detail-grid">
              <div>
                <dt>Event Name</dt>
                <dd>
                  {(selectedParticipant.raw?.eventName as string) || eventConfig.eventName}
                </dd>
              </div>
              <div>
                <dt>Event Date</dt>
                <dd>
                  {(selectedParticipant.raw?.eventDate as string) ||
                    eventConfig.eventDate ||
                    '—'}
                </dd>
              </div>
              <div>
                <dt>Email</dt>
                <dd>{selectedParticipant.email || '—'}</dd>
              </div>
              <div>
                <dt>Ticket ID</dt>
                <dd>{selectedParticipant.ticketNumber || 'Missing'}</dd>
              </div>
              <div>
                <dt>Roll Number</dt>
                <dd>{selectedParticipant.rollNumber || '—'}</dd>
              </div>
              <div>
                <dt>Mobile</dt>
                <dd>{selectedParticipant.mobileNumber || '—'}</dd>
              </div>
              <div>
                <dt>Check-in Time (IST)</dt>
                <dd>
                  {selectedParticipant.checkInTime
                    ? formatIST(selectedParticipant.checkInTime)
                    : 'Not checked in'}
                </dd>
              </div>
              <div>
                <dt>Checked-in By</dt>
                <dd>{selectedParticipant.checkedInByName || '—'}</dd>
              </div>
            </dl>

            <div className="md3-dialog-actions">
              <button
                type="button"
                className="md3-btn md3-btn-primary"
                disabled={!(selectedParticipant.ticketNumber || '').trim() || !selectedParticipant.email}
                onClick={() => handleSendSingleTicket(selectedParticipant)}
              >
                <MailIcon size={16} />
                <span>Send Email</span>
              </button>
              <button
                type="button"
                className="md3-btn md3-btn-green"
                disabled={!(selectedParticipant.ticketNumber || '').trim()}
                onClick={() => handleToggleVerify(selectedParticipant)}
              >
                <CheckCircleIcon size={16} />
                <span>
                  {selectedParticipant.checkInStatus === 'checked_in'
                    ? 'Mark Not Attended'
                    : 'Verify & Check In'}
                </span>
              </button>
              <button
                type="button"
                className="md3-btn md3-btn-outlined"
                onClick={() => setSelectedParticipant(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Batch Send Tickets Confirmation */}
      <ConfirmDialog
        open={confirmBatchMode !== null}
        title={`Send Tickets from Sheet — ${eventConfig.eventName}`}
        description="This will send QR entry pass emails (with each participant's Ticket ID) to all valid rows in the configured spreadsheet."
        confirmLabel="Send Tickets"
        busy={actionBusy}
        onConfirm={handleConfirmBatchTickets}
        onCancel={() => setConfirmBatchMode(null)}
      />
    </div>
  );
}
