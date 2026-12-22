import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Html5Qrcode } from 'html5-qrcode';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import {
  AlertCircleIcon,
  CameraIcon,
  CheckCircleIcon,
  MailIcon,
  QrCodeIcon,
  RefreshIcon,
  SearchIcon,
  SendIcon,
  UserCheckIcon,
} from '../components/ui/Icons';
import { useAuth } from '../context/AuthContext';
import { useEventData } from '../context/EventDataContext';
import { useToast } from '../context/ToastContext';
import {
  findParticipantByQR,
  formatIST,
  parseQRCodePayload,
  performCheckIn,
} from '../services/checkInService';
import { sendEventTicketsBatch, sendTicketToParticipant } from '../services/ticketService';
import type { CheckInResult } from '../types/attendance';
import type { ParticipantRecord } from '../types/participant';

type CheckInMode = 'qr' | 'manual';

export default function CheckInPage() {
  const { user, isSuperAdmin } = useAuth();
  const { eventConfig, participants, refreshData } = useEventData();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialMode: CheckInMode = searchParams.get('mode') === 'manual' ? 'manual' : 'qr';
  const [mode, setMode] = useState<CheckInMode>(initialMode);
  const [manualQuery, setManualQuery] = useState(searchParams.get('q') ?? '');
  const [resendSearch, setResendSearch] = useState('');

  /* QR Scanner State */
  const [scanning, setScanning] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [matchedParticipant, setMatchedParticipant] = useState<ParticipantRecord | null>(null);
  const [scanOutcome, setScanOutcome] = useState<CheckInResult | null>(null);
  const [checkingIn, setCheckingIn] = useState(false);
  const [sendingTicketId, setSendingTicketId] = useState<string | null>(null);
  const [confirmBatchOpen, setConfirmBatchOpen] = useState(false);
  const [batchBusy, setBatchBusy] = useState(false);

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const scannerContainerId = 'gdg-qr-reader';

  useEffect(() => {
    const paramMode = searchParams.get('mode');
    if (paramMode === 'manual' || paramMode === 'qr') {
      setMode(paramMode);
    }
    const q = searchParams.get('q');
    if (q !== null) {
      setManualQuery(q);
    }
  }, [searchParams]);

  const stopScanner = useCallback(async () => {
    try {
      if (scannerRef.current?.isScanning) {
        await scannerRef.current.stop();
      }
    } catch {
      // Ignore if scanner already stopped
    }
    setScanning(false);
  }, []);

  useEffect(() => {
    if (mode !== 'qr') {
      stopScanner();
    }
  }, [mode, stopScanner]);

  useEffect(() => {
    return () => {
      if (scannerRef.current?.isScanning) {
        scannerRef.current.stop().catch(() => {});
      }
    };
  }, []);

  const handleDecodedQR = useCallback(
    async (decodedText: string) => {
      await stopScanner();
      setScanOutcome(null);
      setMatchedParticipant(null);
      setResendSearch('');

      const payload = parseQRCodePayload(decodedText);
      if (!payload) {
        setScanOutcome({
          outcome: 'not_found',
          message: 'Registration Not Found — Empty QR Ticket ID',
        });
        return;
      }

      const { participant, wrongEvent } = findParticipantByQR(
        participants,
        payload,
        eventConfig.eventId,
      );

      if (wrongEvent) {
        setScanOutcome({
          outcome: 'wrong_event',
          message: 'QR Code Belongs to Another Event',
        });
        return;
      }

      if (!participant || !(participant.ticketNumber || '').trim()) {
        setScanOutcome({
          outcome: 'not_found',
          message: `Registration Not Found for Ticket ID "${payload.token}"`,
        });
        return;
      }

      if (participant.checkInStatus === 'checked_in') {
        setScanOutcome({
          outcome: 'already_checked_in',
          message: 'Already Checked In',
          participant: {
            participantId: participant.participantId,
            registrationId: participant.ticketNumber || participant.registrationId,
            name: participant.name,
            rollNumber: participant.rollNumber,
            email: participant.email,
            department: participant.department,
            academicYear: participant.academicYear,
            checkInTime: participant.checkInTime,
            checkedInByName: participant.checkedInByName,
          },
        });
        return;
      }

      setMatchedParticipant(participant);
    },
    [eventConfig.eventId, participants, stopScanner],
  );

  const startScanner = useCallback(async () => {
    setCameraError(null);
    setScanOutcome(null);
    setMatchedParticipant(null);

    try {
      if (!scannerRef.current) {
        scannerRef.current = new Html5Qrcode(scannerContainerId);
      }

      const boxSize = Math.min(250, Math.max(180, Math.floor(window.innerWidth * 0.62)));
      await scannerRef.current.start(
        { facingMode: 'environment' },
        {
          fps: 10,
          qrbox: { width: boxSize, height: boxSize },
          aspectRatio: 1,
        },
        (decodedText) => {
          handleDecodedQR(decodedText);
        },
        () => {
          // Frame without QR code
        },
      );
      setScanning(true);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Camera permission was denied or no camera was detected.';
      setCameraError(msg);
      setScanning(false);
    }
  }, [handleDecodedQR]);

  const executeCheckIn = async (participant: ParticipantRecord, method: 'qr' | 'manual') => {
    if (!user) return;
    if (!(participant.ticketNumber || '').trim()) {
      showToast({
        variant: 'error',
        title: 'Ticket ID Required',
        description: 'This participant does not have a Ticket ID in the spreadsheet.',
      });
      return;
    }

    setCheckingIn(true);
    try {
      const result = await performCheckIn(participant, eventConfig, user, method);
      setScanOutcome(result);
      setMatchedParticipant(null);

      if (result.outcome === 'success') {
        showToast({
          variant: 'success',
          title: 'Check-in Successful',
          description: `${participant.name} (${participant.ticketNumber}) verified & marked Attended.`,
        });
        await refreshData();
      } else if (result.outcome === 'already_checked_in') {
        showToast({
          variant: 'warning',
          title: 'Already Checked In',
          description: result.participant?.checkInTime
            ? `Originally checked in at ${formatIST(result.participant.checkInTime)}`
            : undefined,
        });
      } else {
        showToast({
          variant: 'error',
          title: 'Check-in Failed',
          description: result.message,
        });
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Check-in failed. Please retry.';
      setScanOutcome({ outcome: 'error', message });
      showToast({ variant: 'error', title: 'Check-in Failed', description: message });
    } finally {
      setCheckingIn(false);
    }
  };

  const handleResendEmail = async (participant: ParticipantRecord) => {
    setSendingTicketId(participant.registrationId);
    try {
      const res = await sendTicketToParticipant(participant, eventConfig);
      if (res.sent) {
        showToast({
          variant: 'success',
          title: 'Ticket Email Shared',
          description: res.message,
        });
      } else {
        showToast({
          variant: 'warning',
          title: 'Ticket Not Sent',
          description: res.message,
        });
      }
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Send Email Failed',
        description: err instanceof Error ? err.message : 'Could not send ticket email.',
      });
    } finally {
      setSendingTicketId(null);
    }
  };

  const handleConfirmBatchTickets = async () => {
    setBatchBusy(true);
    try {
      const result = await sendEventTicketsBatch(participants, eventConfig, true);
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
      setBatchBusy(false);
      setConfirmBatchOpen(false);
    }
  };

  const resendCandidates = useMemo(() => {
    const q = resendSearch.trim().toLowerCase();
    if (!q) return [];
    return participants
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.email.toLowerCase().includes(q) ||
          (p.ticketNumber || '').toLowerCase().includes(q) ||
          p.rollNumber.toLowerCase().includes(q),
      )
      .slice(0, 5);
  }, [participants, resendSearch]);

  const manualMatches = useMemo(() => {
    const q = manualQuery.trim().toLowerCase();
    if (!q) return participants.slice(0, 10);
    return participants
      .filter(
        (p) =>
          (p.ticketNumber || '').toLowerCase().includes(q) ||
          p.rollNumber.toLowerCase().includes(q) ||
          p.registrationId.toLowerCase().includes(q) ||
          p.name.toLowerCase().includes(q) ||
          p.email.toLowerCase().includes(q),
      )
      .slice(0, 20);
  }, [manualQuery, participants]);

  const switchMode = (next: CheckInMode) => {
    setMode(next);
    setScanOutcome(null);
    setMatchedParticipant(null);
    setSearchParams((prev) => {
      const updated = new URLSearchParams(prev);
      updated.set('mode', next);
      return updated;
    });
  };

  return (
    <div className="page-stack">
      {/* Mode Switcher */}
      <div className="md3-segmented-control" role="tablist" aria-label="Check-in method">
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'qr'}
          className={`md3-segment-btn ${mode === 'qr' ? 'active' : ''}`}
          onClick={() => switchMode('qr')}
        >
          <QrCodeIcon size={18} />
          <span>QR Ticket Scanner</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'manual'}
          className={`md3-segment-btn ${mode === 'manual' ? 'active' : ''}`}
          onClick={() => switchMode('manual')}
        >
          <UserCheckIcon size={18} />
          <span>Manual Check-in</span>
        </button>
      </div>

      {mode === 'qr' ? (
        <>
          <section className="md3-card scanner-card">
            <div className="scanner-header">
              <div>
                <h2 className="card-section-title">QR Ticket Scanner</h2>
                <p className="card-section-sub">
                  Validates scanned Ticket ID against {eventConfig.eventName} registrations and
                  updates spreadsheet attendance.
                </p>
              </div>
              {scanning && (
                <span className="live-scan-badge">
                  <span className="shell-status-dot" />
                  Scanning
                </span>
              )}
            </div>

            <div className="scanner-viewport">
              <div id={scannerContainerId} className="scanner-reader-box" />
              {!scanning && !matchedParticipant && !scanOutcome && (
                <div className="scanner-placeholder">
                  <CameraIcon size={44} />
                  <p>Camera preview will appear here</p>
                  <span>Tap Start Scanner below to validate participant Ticket IDs.</span>
                </div>
              )}
            </div>

            <div className="scanner-controls">
              {!scanning ? (
                <button
                  type="button"
                  className="md3-btn md3-btn-primary md3-btn-lg"
                  onClick={startScanner}
                  disabled={checkingIn}
                >
                  <CameraIcon size={18} />
                  <span>{scanOutcome ? 'Scan Next Participant' : 'Start Scanner'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  className="md3-btn md3-btn-danger md3-btn-lg"
                  onClick={stopScanner}
                >
                  Stop Scanner
                </button>
              )}
              <button
                type="button"
                className="md3-btn md3-btn-outlined"
                onClick={() => switchMode('manual')}
              >
                Search Manually
              </button>
            </div>

            {cameraError && (
              <div className="md3-alert md3-alert-error" role="alert">
                <AlertCircleIcon size={18} />
                <div>
                  <strong>Camera access unavailable</strong>
                  <p>{cameraError}</p>
                </div>
              </div>
            )}

            {/* Matched Participant Confirmation Card */}
            {matchedParticipant && (
              <div className="checkin-confirm-card">
                <div className="checkin-confirm-header">
                  <span className="status-chip chip-blue">Ticket ID Verified</span>
                  <code className="mono-chip">{matchedParticipant.ticketNumber}</code>
                </div>
                <h3>{matchedParticipant.name}</h3>
                <dl className="detail-grid compact">
                  <div>
                    <dt>Email</dt>
                    <dd>{matchedParticipant.email || '—'}</dd>
                  </div>
                  <div>
                    <dt>Event Name</dt>
                    <dd>
                      {(matchedParticipant.raw?.eventName as string) || eventConfig.eventName}
                    </dd>
                  </div>
                  <div>
                    <dt>Event Date</dt>
                    <dd>
                      {(matchedParticipant.raw?.eventDate as string) ||
                        eventConfig.eventDate ||
                        '—'}
                    </dd>
                  </div>
                  <div>
                    <dt>Roll Number</dt>
                    <dd>{matchedParticipant.rollNumber || '—'}</dd>
                  </div>
                </dl>
                <div className="checkin-confirm-actions">
                  <button
                    type="button"
                    className="md3-btn md3-btn-green md3-btn-lg"
                    onClick={() => executeCheckIn(matchedParticipant, 'qr')}
                    disabled={checkingIn}
                  >
                    <CheckCircleIcon size={18} />
                    <span>{checkingIn ? 'Verifying...' : 'Verify & Mark Attended'}</span>
                  </button>
                  <button
                    type="button"
                    className="md3-btn md3-btn-outlined"
                    onClick={() => {
                      setMatchedParticipant(null);
                      startScanner();
                    }}
                    disabled={checkingIn}
                  >
                    Cancel &amp; Rescan
                  </button>
                </div>
              </div>
            )}

            {/* Outcome Card (with Resend Email helper when QR fails to validate!) */}
            {scanOutcome && (
              <div className={`checkin-outcome-card outcome-${scanOutcome.outcome}`} role="status">
                <div className="outcome-icon-wrap">
                  {scanOutcome.outcome === 'success' ? (
                    <CheckCircleIcon size={28} />
                  ) : (
                    <AlertCircleIcon size={28} />
                  )}
                </div>
                <div className="outcome-body" style={{ width: '100%' }}>
                  <div className="reg-strip-badges" style={{ marginBottom: 6 }}>
                    <span
                      className={`status-chip ${scanOutcome.outcome === 'success' || scanOutcome.outcome === 'already_checked_in' ? 'chip-green' : 'chip-red'}`}
                    >
                      {scanOutcome.outcome === 'success' ||
                      scanOutcome.outcome === 'already_checked_in'
                        ? 'VERIFIED'
                        : 'NOT VALIDATED'}
                    </span>
                    {(scanOutcome.outcome === 'success' ||
                      scanOutcome.outcome === 'already_checked_in') && (
                      <span className="status-chip chip-green">ATTENDANCE: YES</span>
                    )}
                  </div>
                  <h3>{scanOutcome.message}</h3>
                  {scanOutcome.participant && (
                    <div className="outcome-meta">
                      <p>
                        <strong>{scanOutcome.participant.name}</strong>{' '}
                        {scanOutcome.participant.rollNumber &&
                          `(${scanOutcome.participant.rollNumber})`}
                      </p>
                      <p>Ticket ID: {scanOutcome.participant.registrationId}</p>
                      {scanOutcome.participant.checkInTime && (
                        <p>Check-in Time: {formatIST(scanOutcome.participant.checkInTime)}</p>
                      )}
                      {scanOutcome.participant.checkedInByName && (
                        <p>Verified By: {scanOutcome.participant.checkedInByName}</p>
                      )}
                    </div>
                  )}

                  {(scanOutcome.outcome === 'not_found' ||
                    scanOutcome.outcome === 'wrong_event' ||
                    scanOutcome.outcome === 'error') && (
                    <div style={{ marginTop: 12 }}>
                      <p style={{ fontSize: '0.8125rem', fontWeight: 700, marginBottom: 6 }}>
                        Ticket not validating? Find the participant by email or name and resend
                        their ticket:
                      </p>
                      <div className="md3-input-wrap" style={{ marginBottom: 8 }}>
                        <SearchIcon size={16} className="md3-input-icon" />
                        <input
                          type="search"
                          className="md3-input has-icon"
                          placeholder="Search participant email, name, or Ticket ID to resend..."
                          value={resendSearch}
                          onChange={(e) => setResendSearch(e.target.value)}
                        />
                      </div>

                      {resendCandidates.length > 0 && (
                        <div className="quick-results-list" style={{ marginTop: 8 }}>
                          {resendCandidates.map((p) => (
                            <div key={p.registrationId} className="quick-result-row">
                              <div>
                                <strong>{p.name}</strong>
                                <span>
                                  {p.email} · Ticket ID: {p.ticketNumber || 'Missing'}
                                </span>
                              </div>
                              <button
                                type="button"
                                className="md3-btn md3-btn-primary md3-btn-sm"
                                disabled={
                                  !(p.ticketNumber || '').trim() ||
                                  !p.email ||
                                  sendingTicketId === p.registrationId
                                }
                                onClick={() => handleResendEmail(p)}
                              >
                                <SendIcon size={13} />
                                <span>
                                  {sendingTicketId === p.registrationId
                                    ? 'Sending...'
                                    : 'Send Email'}
                                </span>
                              </button>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="outcome-actions">
                        <button
                          type="button"
                          className="md3-btn md3-btn-outlined md3-btn-sm"
                          onClick={startScanner}
                        >
                          <RefreshIcon size={14} />
                          <span>Retry Scan</span>
                        </button>
                        <button
                          type="button"
                          className="md3-btn md3-btn-primary md3-btn-sm"
                          onClick={() => switchMode('manual')}
                        >
                          Search Manually
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>

          {/* Send QR Code Emails Card */}
          {isSuperAdmin && (
            <section className="md3-card qr-email-banner-card">
              <div>
                <h3 className="card-section-title">Send Ticket Emails</h3>
                <p className="card-section-sub">
                  Send QR entry passes from your Google Sheet for {eventConfig.eventName}.
                </p>
              </div>
              <div className="qr-email-actions-row">
                <button
                  type="button"
                  className="md3-btn md3-btn-primary"
                  disabled={participants.length === 0}
                  onClick={() => setConfirmBatchOpen(true)}
                >
                  <MailIcon size={16} />
                  <span>Send Tickets from Sheet</span>
                </button>
              </div>
            </section>
          )}
        </>
      ) : (
        <section className="md3-card">
          <h2 className="card-section-title">Manual Check-in &amp; Send Email</h2>
          <p className="card-section-sub">
            Search by Ticket ID, Roll Number, Participant Name, or Email Address.
          </p>

          <div className="md3-input-wrap manual-search-box">
            <SearchIcon size={18} className="md3-input-icon" />
            <input
              type="search"
              className="md3-input has-icon"
              placeholder="Enter Ticket ID, roll number, name, or email..."
              value={manualQuery}
              onChange={(e) => setManualQuery(e.target.value)}
              autoFocus
              aria-label="Manual check-in search"
            />
          </div>

          {scanOutcome && (
            <div className={`checkin-outcome-card outcome-${scanOutcome.outcome}`} role="status">
              <div className="outcome-icon-wrap">
                {scanOutcome.outcome === 'success' ? (
                  <CheckCircleIcon size={24} />
                ) : (
                  <AlertCircleIcon size={24} />
                )}
              </div>
              <div className="outcome-body">
                <h3>{scanOutcome.message}</h3>
                {scanOutcome.participant && (
                  <p>
                    {scanOutcome.participant.name}
                    {scanOutcome.participant.rollNumber
                      ? ` (${scanOutcome.participant.rollNumber})`
                      : ''}
                    {scanOutcome.participant.checkInTime
                      ? ` · ${formatIST(scanOutcome.participant.checkInTime)}`
                      : ''}
                  </p>
                )}
              </div>
            </div>
          )}

          {participants.length === 0 ? (
            <div className="empty-state-compact">
              <UserCheckIcon size={28} />
              <p>No participants loaded</p>
              <span>Connect your Google Spreadsheet &amp; Apps Script URL in .env.</span>
            </div>
          ) : manualMatches.length === 0 ? (
            <div className="empty-state-compact">
              <AlertCircleIcon size={28} />
              <p>Registration Not Found</p>
              <span>No participant matched &ldquo;{manualQuery}&rdquo;.</span>
            </div>
          ) : (
            <div className="manual-results-list">
              {manualMatches.map((p) => {
                const hasTicketId = Boolean((p.ticketNumber || '').trim());
                return (
                  <article key={p.registrationId} className="manual-participant-row">
                    <div className="manual-p-info">
                      <div className="manual-p-title">
                        <strong>{p.name}</strong>
                        <code className="mono-chip">
                          {p.ticketNumber || 'Missing Ticket ID'}
                        </code>
                      </div>
                      <p className="manual-p-sub">
                        {[
                          p.email,
                          (p.raw?.eventName as string) || eventConfig.eventName,
                          (p.raw?.eventDate as string) || eventConfig.eventDate,
                          p.rollNumber,
                        ]
                          .filter(Boolean)
                          .join(' · ') || 'No additional metadata'}
                      </p>
                      {p.checkInStatus === 'checked_in' && (
                        <p className="manual-checked-meta">
                          Verified · Attended at {formatIST(p.checkInTime)}
                          {p.checkedInByName ? ` by ${p.checkedInByName}` : ''}
                        </p>
                      )}
                    </div>
                    <div className="table-actions-inline">
                      {p.email && (
                        <button
                          type="button"
                          className="md3-btn md3-btn-outlined md3-btn-sm"
                          disabled={!hasTicketId || sendingTicketId === p.registrationId}
                          onClick={() => handleResendEmail(p)}
                        >
                          <SendIcon size={14} />
                          <span>
                            {sendingTicketId === p.registrationId ? 'Sending...' : 'Send Email'}
                          </span>
                        </button>
                      )}
                      {p.checkInStatus === 'checked_in' ? (
                        <span className="status-chip chip-green">Verified · Attended</span>
                      ) : (
                        <button
                          type="button"
                          className="md3-btn md3-btn-green md3-btn-sm"
                          onClick={() => executeCheckIn(p, 'manual')}
                          disabled={!hasTicketId || checkingIn}
                        >
                          <UserCheckIcon size={15} />
                          <span>Check In</span>
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      <ConfirmDialog
        open={confirmBatchOpen}
        title={`Send Tickets from Sheet — ${eventConfig.eventName}`}
        description="This will dispatch QR entry pass emails to all valid rows in the configured spreadsheet."
        confirmLabel="Send Tickets"
        busy={batchBusy}
        onConfirm={handleConfirmBatchTickets}
        onCancel={() => setConfirmBatchOpen(false)}
      />
    </div>
  );
}
