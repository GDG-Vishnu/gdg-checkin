import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { LogOutIcon, ShieldIcon, UserIcon } from '../components/ui/Icons';
import { APP_BRANDING, extractSpreadsheetId } from '../config/eventConfig';
import { useAuth } from '../context/AuthContext';
import { useEventData } from '../context/EventDataContext';
import { useToast } from '../context/ToastContext';
import {
  listAuthorizedMembers,
  removeAuthorizedMember,
  seedDefaultAdminsCollection,
  upsertAuthorizedMember,
} from '../services/authService';
import type { AuthorizedMember, UserRole } from '../types/auth';
import type { EventConfig, RegistrationSource } from '../types/event';

export default function SettingsPage() {
  const { user, isSuperAdmin, logout } = useAuth();
  const { eventConfig, updateEventConfig } = useEventData();
  const { showToast } = useToast();

  /* Event Form State */
  const [formState, setFormState] = useState<EventConfig>(eventConfig);
  const [savingConfig, setSavingConfig] = useState(false);

  /* Member Allowlist State (Super Admin) */
  const [members, setMembers] = useState<AuthorizedMember[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('gdg_member');
  const [savingMember, setSavingMember] = useState(false);

  useEffect(() => {
    setFormState(eventConfig);
  }, [eventConfig]);

  const loadMembers = useCallback(async () => {
    if (!isSuperAdmin) return;
    setLoadingMembers(true);
    try {
      const list = await listAuthorizedMembers();
      setMembers(list);
    } catch {
      // Handled gracefully if collection is not readable yet
    } finally {
      setLoadingMembers(false);
    }
  }, [isSuperAdmin]);

  useEffect(() => {
    loadMembers();
  }, [loadMembers]);

  const handleSaveConfig = async (e: FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin) return;
    setSavingConfig(true);
    try {
      const normalizedConfig: EventConfig = {
        ...formState,
        spreadsheetId:
          extractSpreadsheetId(formState.spreadsheetUrl || formState.spreadsheetId) ||
          formState.spreadsheetId,
      };
      await updateEventConfig(normalizedConfig);
      showToast({
        variant: 'success',
        title: 'Event Configuration Saved',
        description: `Updated settings for ${normalizedConfig.eventName}.`,
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Save Failed',
        description: err instanceof Error ? err.message : 'Unable to save event configuration.',
      });
    } finally {
      setSavingConfig(false);
    }
  };

  const handleSeedDefaultAdmins = async () => {
    if (!isSuperAdmin || !user) return;
    setSavingMember(true);
    try {
      await seedDefaultAdminsCollection(user.email);
      showToast({
        variant: 'success',
        title: 'Admins Collection Synced',
        description: 'admin1 through admin5 are synced in Firestore admins collection.',
      });
      await loadMembers();
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Sync Failed',
        description: err instanceof Error ? err.message : 'Could not seed admins collection.',
      });
    } finally {
      setSavingMember(false);
    }
  };

  const handleAddMember = async (e: FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin || !user) return;
    setSavingMember(true);
    try {
      await upsertAuthorizedMember(
        {
          email: newEmail,
          displayName: newName,
          role: newRole,
          active: true,
        },
        user.email,
      );
      setNewEmail('');
      setNewName('');
      setNewRole('gdg_member');
      showToast({ variant: 'success', title: 'Authorized Member Added' });
      await loadMembers();
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Failed to Add Member',
        description: err instanceof Error ? err.message : 'Could not update allowlist.',
      });
    } finally {
      setSavingMember(false);
    }
  };

  const handleRemoveMember = async (id: string) => {
    if (!isSuperAdmin) return;
    try {
      await removeAuthorizedMember(id);
      showToast({ variant: 'info', title: 'Member Access Removed' });
      await loadMembers();
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Failed to Remove Member',
        description: err instanceof Error ? err.message : 'Could not remove member.',
      });
    }
  };

  return (
    <div className="page-stack">
      {/* User Profile Card (also serves Mobile Profile tab) */}
      <section className="md3-card profile-card">
        <div className="profile-left">
          <div className="profile-avatar-lg">
            {user?.photoURL ? (
              <img src={user.photoURL} alt={user.displayName} />
            ) : (
              <UserIcon size={28} />
            )}
          </div>
          <div>
            <div className="profile-name-row">
              <h2>{user?.displayName || 'GDG VITB Member'}</h2>
              <span className={`status-chip ${isSuperAdmin ? 'chip-blue' : 'chip-green'}`}>
                <ShieldIcon size={13} />
                <span>{isSuperAdmin ? 'Super Admin' : 'GDG Member'}</span>
              </span>
            </div>
            <p className="profile-email">{user?.email}</p>
            <p className="profile-org">
              {APP_BRANDING.fullOrganizationName} · {APP_BRANDING.universityName}
            </p>
          </div>
        </div>
        <button type="button" className="md3-btn md3-btn-outlined" onClick={logout}>
          <LogOutIcon size={16} />
          <span>Sign out</span>
        </button>
      </section>

      {/* Centralized Event Configuration */}
      <section className="md3-card">
        <div className="card-header-between">
          <div>
            <h3 className="card-section-title">Centralized Event Configuration</h3>
            <p className="card-section-sub">
              {isSuperAdmin
                ? 'Manage event details and registration data source.'
                : 'Read-only view. Only Super Admins can modify event settings.'}
            </p>
          </div>
        </div>

        <form onSubmit={handleSaveConfig} className="settings-form-grid">
          <label className="md3-field">
            <span>Event ID</span>
            <input
              type="text"
              className="md3-input"
              placeholder="e.g. cloud-computing-workshop-2026"
              value={formState.eventId}
              disabled={!isSuperAdmin}
              onChange={(e) => setFormState((s) => ({ ...s, eventId: e.target.value }))}
            />
          </label>

          <label className="md3-field">
            <span>Event Name</span>
            <input
              type="text"
              className="md3-input"
              value={formState.eventName}
              disabled={!isSuperAdmin}
              onChange={(e) => setFormState((s) => ({ ...s, eventName: e.target.value }))}
            />
          </label>

          <label className="md3-field">
            <span>Event Date</span>
            <input
              type="text"
              className="md3-input"
              placeholder="Pending configuration"
              value={formState.eventDate}
              disabled={!isSuperAdmin}
              onChange={(e) => setFormState((s) => ({ ...s, eventDate: e.target.value }))}
            />
          </label>

          <label className="md3-field">
            <span>Event Time</span>
            <input
              type="text"
              className="md3-input"
              placeholder="Pending configuration"
              value={formState.eventTime}
              disabled={!isSuperAdmin}
              onChange={(e) => setFormState((s) => ({ ...s, eventTime: e.target.value }))}
            />
          </label>

          <label className="md3-field">
            <span>Venue</span>
            <input
              type="text"
              className="md3-input"
              placeholder="Pending configuration"
              value={formState.venue}
              disabled={!isSuperAdmin}
              onChange={(e) => setFormState((s) => ({ ...s, venue: e.target.value }))}
            />
          </label>

          <label className="md3-field">
            <span>Organizer Name</span>
            <input
              type="text"
              className="md3-input"
              value={formState.organizerName}
              disabled={!isSuperAdmin}
              onChange={(e) => setFormState((s) => ({ ...s, organizerName: e.target.value }))}
            />
          </label>

          <label className="md3-field">
            <span>Registration Data Source</span>
            <select
              className="md3-select"
              value={formState.registrationDataSource}
              disabled={!isSuperAdmin}
              onChange={(e) =>
                setFormState((s) => ({
                  ...s,
                  registrationDataSource: e.target.value as RegistrationSource,
                }))
              }
            >
              <option value="firebase">Firebase (Firestore / Realtime DB)</option>
              <option value="google_sheets">Google Sheets</option>
            </select>
          </label>

          <label className="md3-field">
            <span>Registration Capacity</span>
            <input
              type="number"
              min="0"
              className="md3-input"
              placeholder="Optional"
              value={formState.registrationCapacity ?? ''}
              disabled={!isSuperAdmin}
              onChange={(e) =>
                setFormState((s) => ({
                  ...s,
                  registrationCapacity: e.target.value ? Number(e.target.value) : null,
                }))
              }
            />
          </label>

          <label className="md3-field">
            <span>Google Spreadsheet URL</span>
            <input
              type="url"
              className="md3-input"
              placeholder="https://docs.google.com/spreadsheets/d/..."
              value={formState.spreadsheetUrl ?? ''}
              disabled={!isSuperAdmin}
              onChange={(e) =>
                setFormState((s) => ({
                  ...s,
                  spreadsheetUrl: e.target.value,
                  spreadsheetId: extractSpreadsheetId(e.target.value),
                }))
              }
            />
          </label>

          <label className="md3-field">
            <span>Sheet Tab Name</span>
            <input
              type="text"
              className="md3-input"
              placeholder="Form Responses 1"
              value={formState.sheetName ?? ''}
              disabled={!isSuperAdmin}
              onChange={(e) => setFormState((s) => ({ ...s, sheetName: e.target.value }))}
            />
          </label>

          <label className="md3-field md3-field-full">
            <span>Event Logo URL</span>
            <input
              type="url"
              className="md3-input"
              placeholder="https://... or /logo.png"
              value={formState.eventLogo}
              disabled={!isSuperAdmin}
              onChange={(e) => setFormState((s) => ({ ...s, eventLogo: e.target.value }))}
            />
          </label>

          <label className="md3-field md3-field-full">
            <span>Event Description</span>
            <textarea
              rows={3}
              className="md3-input"
              placeholder="Pending configuration"
              value={formState.eventDescription}
              disabled={!isSuperAdmin}
              onChange={(e) => setFormState((s) => ({ ...s, eventDescription: e.target.value }))}
            />
          </label>

          {isSuperAdmin && (
            <div className="md3-field-full settings-actions">
              <button type="submit" className="md3-btn md3-btn-primary" disabled={savingConfig}>
                {savingConfig ? 'Saving...' : 'Save Event Configuration'}
              </button>
            </div>
          )}
        </form>
      </section>

      {/* Authorized GDG Members (Super Admin Only) */}
      {isSuperAdmin && (
        <section className="md3-card">
          <div className="card-header-between">
            <div>
              <h3 className="card-section-title">Authorized GDG VITB Admins (`admins` collection)</h3>
              <p className="card-section-sub">
                Documents <code>admin1</code>..<code>admin5</code> in Firestore <code>admins</code>{' '}
                collection control portal access. Permissions are enforced via Firebase Security Rules.
              </p>
            </div>
            <button
              type="button"
              className="md3-btn md3-btn-tonal md3-btn-sm"
              onClick={handleSeedDefaultAdmins}
              disabled={savingMember}
            >
              Sync admin1–admin5
            </button>
          </div>

          <form onSubmit={handleAddMember} className="member-add-row">
            <input
              type="email"
              required
              className="md3-input"
              placeholder="Member Google Email"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
            />
            <input
              type="text"
              className="md3-input"
              placeholder="Display Name"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
            />
            <select
              className="md3-select"
              value={newRole}
              onChange={(e) => setNewRole(e.target.value as UserRole)}
            >
              <option value="gdg_member">GDG Member</option>
              <option value="super_admin">Super Admin</option>
            </select>
            <button type="submit" className="md3-btn md3-btn-primary" disabled={savingMember}>
              {savingMember ? 'Adding...' : 'Add Member'}
            </button>
          </form>

          {loadingMembers ? (
            <p className="empty-inline-text">Loading authorized members...</p>
          ) : members.length === 0 ? (
            <p className="empty-inline-text">No member records found in Firestore allowlist.</p>
          ) : (
            <div className="member-list">
              {members.map((m) => (
                <div key={m.id} className="member-row">
                  <div>
                    <strong>{m.displayName || m.email}</strong>
                    <span>{m.email}</span>
                  </div>
                  <div className="member-row-actions">
                    <span className={`status-chip ${m.role === 'super_admin' ? 'chip-blue' : 'chip-green'}`}>
                      {m.role === 'super_admin' ? 'Super Admin' : 'GDG Member'}
                    </span>
                    {m.email !== user?.email && (
                      <button
                        type="button"
                        className="md3-btn md3-btn-outlined md3-btn-sm"
                        onClick={() => handleRemoveMember(m.id)}
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
