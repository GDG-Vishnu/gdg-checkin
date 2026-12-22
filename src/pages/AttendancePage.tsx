import { useMemo, useState } from 'react';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import {
  ClipboardCheckIcon,
  DownloadIcon,
  UndoIcon,
} from '../components/ui/Icons';
import { useAuth } from '../context/AuthContext';
import { useEventData } from '../context/EventDataContext';
import { useToast } from '../context/ToastContext';
import { exportAttendanceCSV } from '../services/attendanceService';
import { formatIST, undoCheckIn } from '../services/checkInService';
import type { ParticipantRecord } from '../types/participant';

export default function AttendancePage() {
  const { user, isSuperAdmin } = useAuth();
  const { eventConfig, participants, activityLogs, stats, refreshData } = useEventData();
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState<'records' | 'logs'>('records');
  const [undoTarget, setUndoTarget] = useState<ParticipantRecord | null>(null);
  const [busy, setBusy] = useState(false);

  const checkedInList = useMemo(
    () =>
      participants
        .filter((p) => p.checkInStatus === 'checked_in')
        .sort((a, b) => (b.checkInTime ?? '').localeCompare(a.checkInTime ?? '')),
    [participants],
  );

  const handleExport = () => {
    exportAttendanceCSV(participants, eventConfig);
    showToast({
      variant: 'success',
      title: 'Attendance Report Exported',
      description: `Downloaded CSV for ${eventConfig.eventName}.`,
    });
  };

  const handleConfirmUndo = async () => {
    if (!undoTarget || !user) return;
    setBusy(true);
    try {
      await undoCheckIn(undoTarget, eventConfig, user);
      showToast({
        variant: 'info',
        title: 'Check-in Undone',
        description: `${undoTarget.name} moved back to pending.`,
      });
      await refreshData();
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Action Failed',
        description: err instanceof Error ? err.message : 'Unable to undo check-in.',
      });
    } finally {
      setBusy(false);
      setUndoTarget(null);
    }
  };

  return (
    <div className="page-stack">
      <section className="md3-card attendance-header-card">
        <div>
          <h2 className="card-section-title">Attendance Records &amp; Logs</h2>
          <p className="card-section-sub">
            {stats.checkedIn} of {stats.totalRegistered} registered participants checked in (
            {stats.attendancePercentage}%)
          </p>
        </div>

        {isSuperAdmin && (
          <button
            type="button"
            className="md3-btn md3-btn-primary"
            onClick={handleExport}
            disabled={participants.length === 0}
          >
            <DownloadIcon size={18} />
            <span>Export CSV Report</span>
          </button>
        )}
      </section>

      <div className="md3-segmented-control" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'records'}
          className={`md3-segment-btn ${activeTab === 'records' ? 'active' : ''}`}
          onClick={() => setActiveTab('records')}
        >
          Checked-in ({checkedInList.length})
        </button>
        {isSuperAdmin && (
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'logs'}
            className={`md3-segment-btn ${activeTab === 'logs' ? 'active' : ''}`}
            onClick={() => setActiveTab('logs')}
          >
            Activity Logs ({activityLogs.length})
          </button>
        )}
      </div>

      {activeTab === 'records' ? (
        checkedInList.length === 0 ? (
          <div className="md3-card empty-state-block">
            <ClipboardCheckIcon size={36} />
            <h3>No attendance records yet</h3>
            <p>Participants checked in via QR scanner or manual search will appear here.</p>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="md3-card table-card desktop-only">
              <table className="md3-table">
                <thead>
                  <tr>
                    <th>Participant</th>
                    <th>Ticket / Reg ID</th>
                    <th>Roll Number</th>
                    <th>Check-in Time (IST)</th>
                    <th>Checked-in By</th>
                    {isSuperAdmin && <th>Action</th>}
                  </tr>
                </thead>
                <tbody>
                  {checkedInList.map((p) => (
                    <tr key={p.registrationId}>
                      <td>
                        <strong>{p.name}</strong>
                        <div className="table-subtext">{p.department || p.email || '—'}</div>
                      </td>
                      <td>
                        <code className="mono-chip">{p.ticketNumber || p.registrationId}</code>
                      </td>
                      <td>{p.rollNumber || '—'}</td>
                      <td>{formatIST(p.checkInTime)}</td>
                      <td>{p.checkedInByName || '—'}</td>
                      {isSuperAdmin && (
                        <td>
                          <button
                            type="button"
                            className="md3-btn md3-btn-outlined md3-btn-sm"
                            onClick={() => setUndoTarget(p)}
                          >
                            <UndoIcon size={14} />
                            <span>Undo</span>
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="mobile-cards-list mobile-only">
              {checkedInList.map((p) => (
                <article key={p.registrationId} className="md3-card mobile-attendance-card">
                  <div className="mobile-att-top">
                    <div>
                      <strong>{p.name}</strong>
                      <p className="table-subtext">{p.email || p.department || '—'}</p>
                    </div>
                    <span className="status-chip chip-green">Checked In</span>
                  </div>
                  <div className="mobile-att-meta">
                    <span>Ticket: {p.ticketNumber || p.registrationId}</span>
                    {p.rollNumber && <span>Roll: {p.rollNumber}</span>}
                    <span>Time: {formatIST(p.checkInTime)}</span>
                    {p.checkedInByName && <span>By: {p.checkedInByName}</span>}
                  </div>
                  {isSuperAdmin && (
                    <button
                      type="button"
                      className="md3-btn md3-btn-outlined md3-btn-sm"
                      onClick={() => setUndoTarget(p)}
                    >
                      <UndoIcon size={14} />
                      <span>Undo Check-in</span>
                    </button>
                  )}
                </article>
              ))}
            </div>
          </>
        )
      ) : activityLogs.length === 0 ? (
        <div className="md3-card empty-state-block">
          <ClipboardCheckIcon size={36} />
          <h3>No activity logs available</h3>
          <p>Check-in and undo events performed in Firestore will appear here.</p>
        </div>
      ) : (
        <>
          <div className="md3-card table-card desktop-only">
            <table className="md3-table">
              <thead>
                <tr>
                  <th>Time (IST)</th>
                  <th>Action</th>
                  <th>Participant</th>
                  <th>Method</th>
                  <th>Authorized Member</th>
                </tr>
              </thead>
              <tbody>
                {activityLogs.map((log) => (
                  <tr key={log.id}>
                    <td>{formatIST(log.performedAt)}</td>
                    <td>
                      <span
                        className={`status-chip ${log.action === 'check_in' ? 'chip-green' : 'chip-red'}`}
                      >
                        {log.action === 'check_in' ? 'Check-in' : 'Undo'}
                      </span>
                    </td>
                    <td>
                      <strong>{log.participantName}</strong>
                      <div className="table-subtext">{log.rollNumber || log.registrationId}</div>
                    </td>
                    <td>{log.method.toUpperCase()}</td>
                    <td>{log.performedByName}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mobile-cards-list mobile-only">
            {activityLogs.map((log) => (
              <article key={log.id} className="md3-card mobile-attendance-card">
                <div className="mobile-att-top">
                  <div>
                    <strong>{log.participantName}</strong>
                    <p className="table-subtext">{log.rollNumber || log.registrationId}</p>
                  </div>
                  <span
                    className={`status-chip ${log.action === 'check_in' ? 'chip-green' : 'chip-red'}`}
                  >
                    {log.action === 'check_in' ? 'Check-in' : 'Undo'}
                  </span>
                </div>
                <div className="mobile-att-meta">
                  <span>Method: {log.method.toUpperCase()}</span>
                  <span>By: {log.performedByName}</span>
                  <span>{formatIST(log.performedAt)}</span>
                </div>
              </article>
            ))}
          </div>
        </>
      )}

      <ConfirmDialog
        open={Boolean(undoTarget)}
        title="Undo Check-in"
        description={
          undoTarget
            ? `Are you sure you want to undo the check-in for ${undoTarget.name}?`
            : ''
        }
        confirmLabel="Yes, Undo"
        variant="danger"
        busy={busy}
        onConfirm={handleConfirmUndo}
        onCancel={() => setUndoTarget(null)}
      />
    </div>
  );
}
