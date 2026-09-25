import { useState, useCallback, useEffect, type FormEvent, type ChangeEvent } from 'react';
import {
  submitFormToGAS,
  prepareFormData,
  getRegistrationStatus,
  fetchRegisteredStats,
  fetchRegistrationsFromGAS,
} from '../services/googleAppsScript';
import {
  submitRegistrationToFirestore,
  getRegistrationsFromFirestore,
} from '../services/firestoreEventService';
import { signInWithGoogle, signOutUser, type VerifiedUser } from '../services/authService';
import type { RegistrationSubmission } from '../types/event';
import './EventRegistration.css';

/* ===== Event Configuration ===== */
const EVENT_CONFIG = {
  title: 'SharkZ',
  tagline: 'Where Gen Z Ideas Make Waves',
  description:
    'SharkZ is an elite startup pitch event organized by the Department of Computer Science & Business Systems (CSBS), Vishnu Institute of Technology.',
  eventDate: '26 September 2026',
  venue: 'VIT Bhimavaram',
  maxTeams: 15,
  maxParticipants: 60,
  spreadsheetId: '1-SiRyWfFxQATg6mqPzzjuhlFlln9oyAxTCe5ITc52p8',
};

const ELIGIBLE_YEARS = ['2nd Year CSBS', '3rd Year CSBS'];
const ELIGIBLE_BRANCHES = ['CSBS', 'CS & BS'];
const SECTIONS = ['A', 'B', 'C', 'D'];

/* ===== Types ===== */
interface TeamMember {
  name: string;
  email: string;
  phone: string;
  year: string;
  branch: string;
  section: string;
}

interface FormData {
  leaderName: string;
  email: string;
  phone: string;
  year: string;
  branch: string;
  section: string;
  teamName: string;
  teamSize: number; // 3 or 4
  teamMembers: TeamMember[]; // length = teamSize - 1
}

interface TeamMemberError {
  name?: string;
  email?: string;
  phone?: string;
  year?: string;
  branch?: string;
  section?: string;
}

interface FormErrors {
  leaderName?: string;
  email?: string;
  phone?: string;
  year?: string;
  branch?: string;
  section?: string;
  teamName?: string;
  teamSize?: string;
  teamMembers?: TeamMemberError[];
  duplicateError?: string;
}

type AlertState = {
  type: 'success' | 'error';
  title: string;
  message: string;
  registrationData?: {
    registrationId: string;
    ticketNumber: string;
    teamName: string;
    teamSize: number;
  };
} | null;

/* ===== Initial Form State ===== */
const initialFormData: FormData = {
  leaderName: '',
  email: '',
  phone: '',
  year: '2nd Year CSBS',
  branch: 'CSBS',
  section: 'A',
  teamName: '',
  teamSize: 4, // Default 4 members (options: 3 or 4 members, max 4)
  teamMembers: [
    { name: '', email: '', phone: '', year: '2nd Year CSBS', branch: 'CSBS', section: 'A' },
    { name: '', email: '', phone: '', year: '2nd Year CSBS', branch: 'CSBS', section: 'A' },
    { name: '', email: '', phone: '', year: '2nd Year CSBS', branch: 'CSBS', section: 'A' },
  ],
};

/* ===== Validation Helpers ===== */
const isValidEmail = (email: string): boolean =>
  /^[^\s@]+@vishnu\.edu\.in$/i.test(email.trim());

const isValidPhone = (phone: string): boolean =>
  /^\d{10}$/.test(phone.replace(/[\s\-()]/g, ''));

export default function EventRegistration() {
  const [formData, setFormData] = useState<FormData>(initialFormData);
  const [errors, setErrors] = useState<FormErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [alert, setAlert] = useState<AlertState>(null);

  /* --- Registrations capacity & stats state --- */
  const [existingRegistrations, setExistingRegistrations] = useState<RegistrationSubmission[]>([]);
  const [registeredTeamsCount, setRegisteredTeamsCount] = useState(0);
  const [registeredParticipantsCount, setRegisteredParticipantsCount] = useState(0);
  const [slotsLoading, setSlotsLoading] = useState(true);

  /* --- Registration open/closed status --- */
  const [registrationOpen, setRegistrationOpen] = useState(true);
  const [regStatusLoading, setRegStatusLoading] = useState(true);

  /* --- Google Auth state --- */
  const [emailVerified, setEmailVerified] = useState(false);
  const [emailVerifying, setEmailVerifying] = useState(false);
  const [emailVerifyError, setEmailVerifyError] = useState<string | null>(null);
  const [verifiedUser, setVerifiedUser] = useState<VerifiedUser | null>(null);

  /* --- Fetch live registration capacity stats (Google Spreadsheet + Firestore) --- */
  const loadStats = useCallback(async () => {
    try {
      setSlotsLoading(true);
      let teamCount = 0;
      let participantCount = 0;
      let gasDataFetched = false;

      // 1. Fetch live data directly from the Google Spreadsheet via Apps Script
      try {
        const gasRegs = await fetchRegistrationsFromGAS('sharkz-2026', EVENT_CONFIG.spreadsheetId, 'SharkZ');
        if (Array.isArray(gasRegs)) {
          // Filter valid rows
          const validRegs = gasRegs.filter((r) => r.teamName?.trim() || r.registrationId?.trim() || r.ticketNumber?.trim());
          gasDataFetched = true;
          teamCount = validRegs.length;
          participantCount = validRegs.reduce((sum, r) => sum + (Number(r.teamSize) || (r.members ? r.members.length : 4)), 0);
          setExistingRegistrations(validRegs.map((r) => ({
            registrationId: r.registrationId || '',
            ticketNumber: r.ticketNumber || '',
            eventId: 'sharkz-2026',
            eventName: 'SharkZ',
            submittedAt: r.timestamp || '',
            formData: {
              teamName: r.teamName,
              email: r.members?.[0]?.email || '',
              phone: r.members?.[0]?.phone || '',
              leaderName: r.members?.[0]?.name || '',
            },
            teamMembers: r.members?.slice(1) || [],
            verified: Boolean(r.isVerified),
          })));
        } else {
          // If registrations array is empty, check slot totals from the sheet
          const stats = await fetchRegisteredStats('sharkz-2026', EVENT_CONFIG.spreadsheetId);
          if (stats.totalTeams > 0 || stats.totalRegistered > 0) {
            gasDataFetched = true;
            teamCount = stats.totalTeams;
            participantCount = stats.totalRegistered;
          }
        }
      } catch (gasErr) {
        console.warn('Apps Script stats fetch:', gasErr);
      }

      // 2. If Google Spreadsheet has 0 or failed, fallback to Firestore
      if (!gasDataFetched) {
        const firestoreRegs = await getRegistrationsFromFirestore('sharkz-2026');
        teamCount = firestoreRegs.length;
        participantCount = firestoreRegs.reduce((sum, r) => {
          const size = Number(r.formData?.teamSize || (r.teamMembers ? r.teamMembers.length + 1 : 4));
          return sum + size;
        }, 0);
        setExistingRegistrations(firestoreRegs);
      }

      setRegisteredTeamsCount(teamCount);
      setRegisteredParticipantsCount(participantCount);
    } catch (err) {
      console.warn('Failed to fetch SharkZ registration stats:', err);
    } finally {
      setSlotsLoading(false);
    }
  }, []);

  // Initial load + periodic auto-refresh every 15s so spreadsheet edits reflect in real time
  useEffect(() => {
    loadStats();
    const interval = setInterval(() => {
      loadStats();
    }, 15000);
    return () => clearInterval(interval);
  }, [loadStats]);

  /* --- Check Admin registration status --- */
  useEffect(() => {
    const checkStatus = async () => {
      try {
        setRegStatusLoading(true);
        const status = await getRegistrationStatus();
        setRegistrationOpen(status.registrationOpen);
      } catch {
        setRegistrationOpen(true);
      } finally {
        setRegStatusLoading(false);
      }
    };
    checkStatus();
  }, []);

  // Compute remaining team slots — strictly 15 teams limit (each team has 3–4 members)
  const isCapacityFull = registeredTeamsCount >= EVENT_CONFIG.maxTeams;
  const isRegistrationClosed = !registrationOpen || isCapacityFull;
  const remainingTeamSlots = Math.max(0, EVENT_CONFIG.maxTeams - registeredTeamsCount);
  const slotsPercent = Math.min(100, Math.round((registeredTeamsCount / EVENT_CONFIG.maxTeams) * 100));

  /* --- Google Sign-In verification handler --- */
  const handleVerifyEmail = useCallback(async () => {
    setEmailVerifyError(null);
    setEmailVerifying(true);

    try {
      const user = await signInWithGoogle();
      setVerifiedUser(user);
      setFormData((prev) => ({
        ...prev,
        email: user.email,
        leaderName: user.displayName || prev.leaderName,
      }));
      setEmailVerified(true);
      setErrors((prev) => ({ ...prev, email: undefined, leaderName: undefined }));
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Sign-in failed. Please try again.';
      if (message.includes('popup-closed-by-user') || message.includes('cancelled')) {
        setEmailVerifyError(null);
      } else {
        setEmailVerifyError(message);
      }
    } finally {
      setEmailVerifying(false);
    }
  }, []);

  /* --- Reset verification --- */
  const handleResetVerification = useCallback(async () => {
    try { await signOutUser(); } catch { /* ignore */ }
    setEmailVerified(false);
    setVerifiedUser(null);
    setEmailVerifyError(null);
    setFormData((prev) => ({ ...prev, email: '', leaderName: '' }));
  }, []);

  /* --- Field Change Handler --- */
  const handleChange = useCallback(
    (e: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
      const { name, value, type } = e.target;
      const checked = (e.target as HTMLInputElement).checked;

      setFormData((prev) => {
        const updated = { ...prev, [name]: type === 'checkbox' ? checked : value };

        // Handle teamSize change (strictly 3 or 4!)
        if (name === 'teamSize') {
          const newSize = parseInt(value, 10) || 3;
          updated.teamSize = newSize;
          const extraNeeded = newSize - 1;
          const current = prev.teamMembers;

          if (extraNeeded > current.length) {
            updated.teamMembers = [
              ...current,
              ...Array.from({ length: extraNeeded - current.length }, () => ({
                name: '',
                email: '',
                phone: '',
                year: '2nd Year CSBS',
                branch: 'CSBS',
                section: 'A',
              })),
            ];
          } else {
            updated.teamMembers = current.slice(0, extraNeeded);
          }
        }

        return updated;
      });

      setErrors((prev) => ({ ...prev, [name]: undefined, duplicateError: undefined }));
    },
    []
  );

  /* --- Member Field Change --- */
  const handleMemberChange = useCallback(
    (index: number, field: keyof TeamMember, value: string) => {
      setFormData((prev) => {
        const members = [...prev.teamMembers];
        members[index] = { ...members[index], [field]: value };
        return { ...prev, teamMembers: members };
      });

      setErrors((prev) => {
        if (!prev.teamMembers) return prev;
        const memberErrors = [...prev.teamMembers];
        if (memberErrors[index]) {
          memberErrors[index] = { ...memberErrors[index], [field]: undefined };
        }
        return { ...prev, teamMembers: memberErrors, duplicateError: undefined };
      });
    },
    []
  );

  /* --- Comprehensive Form Validation --- */
  const validate = useCallback((): boolean => {
    const newErrors: FormErrors = {};
    let isValid = true;

    // Leader validation
    if (!formData.leaderName.trim()) {
      newErrors.leaderName = 'Team leader name is required';
      isValid = false;
    }
    if (!formData.email.trim()) {
      newErrors.email = 'Email is required';
      isValid = false;
    } else if (!isValidEmail(formData.email)) {
      newErrors.email = 'Only @vishnu.edu.in emails are allowed';
      isValid = false;
    }
    if (!formData.phone.trim()) {
      newErrors.phone = 'Phone number is required';
      isValid = false;
    } else if (!isValidPhone(formData.phone)) {
      newErrors.phone = 'Enter a valid 10-digit phone number';
      isValid = false;
    }
    if (!ELIGIBLE_YEARS.includes(formData.year)) {
      newErrors.year = 'Eligibility restricted to 2nd & 3rd Year CSBS';
      isValid = false;
    }
    if (!ELIGIBLE_BRANCHES.includes(formData.branch)) {
      newErrors.branch = 'Eligibility restricted to CSBS students';
      isValid = false;
    }

    // Team Setup validation
    if (!formData.teamName.trim()) {
      newErrors.teamName = 'Team name is required';
      isValid = false;
    }

    if (formData.teamSize !== 3 && formData.teamSize !== 4) {
      newErrors.teamSize = 'Team size must be strictly 3 or 4 members';
      isValid = false;
    }

    // Team Members validation
    const memberErrors: TeamMemberError[] = [];
    const allEmails: string[] = [formData.email.trim().toLowerCase()];
    const allPhones: string[] = [formData.phone.replace(/[\s\-()]/g, '')];

    formData.teamMembers.forEach((member, idx) => {
      const mErr: TeamMemberError = {};
      const num = idx + 2;

      if (!member.name.trim()) {
        mErr.name = `Member ${num} name is required`;
        isValid = false;
      }
      if (!member.email.trim()) {
        mErr.email = `Member ${num} email is required`;
        isValid = false;
      } else if (!isValidEmail(member.email)) {
        mErr.email = 'Only @vishnu.edu.in emails are allowed';
        isValid = false;
      } else {
        allEmails.push(member.email.trim().toLowerCase());
      }

      if (!member.phone.trim()) {
        mErr.phone = `Member ${num} phone is required`;
        isValid = false;
      } else if (!isValidPhone(member.phone)) {
        mErr.phone = 'Enter a valid 10-digit phone number';
        isValid = false;
      } else {
        allPhones.push(member.phone.replace(/[\s\-()]/g, ''));
      }

      if (!ELIGIBLE_YEARS.includes(member.year)) {
        mErr.year = 'Only 2nd & 3rd Year CSBS eligible';
        isValid = false;
      }
      if (!ELIGIBLE_BRANCHES.includes(member.branch)) {
        mErr.branch = 'Only CSBS students eligible';
        isValid = false;
      }

      memberErrors.push(mErr);
    });

    if (memberErrors.some((e) => e.name || e.email || e.phone || e.year || e.branch)) {
      newErrors.teamMembers = memberErrors;
    }

    // Check duplicate emails & phones within the form
    const emailSet = new Set<string>();
    for (const email of allEmails) {
      if (emailSet.has(email)) {
        newErrors.duplicateError = `Duplicate email found within team: ${email}. Each person must use a unique email.`;
        isValid = false;
        break;
      }
      emailSet.add(email);
    }

    const phoneSet = new Set<string>();
    for (const phone of allPhones) {
      if (phoneSet.has(phone)) {
        newErrors.duplicateError = `Duplicate phone number found within team: ${phone}.`;
        isValid = false;
        break;
      }
      phoneSet.add(phone);
    }

    // Check duplicate registrations against database (Team name, emails, phone numbers)
    const normalizedTeamName = formData.teamName.trim().toLowerCase();
    for (const reg of existingRegistrations) {
      if (reg.formData?.teamName?.trim().toLowerCase() === normalizedTeamName) {
        newErrors.duplicateError = `Team name "${formData.teamName}" is already registered. Please choose a different team name.`;
        isValid = false;
        break;
      }

      const regEmails: string[] = [];
      const regPhones: string[] = [];

      if (reg.formData?.email) regEmails.push(reg.formData.email.trim().toLowerCase());
      if (reg.formData?.phone) regPhones.push(reg.formData.phone.replace(/[\s\-()]/g, ''));

      (reg.teamMembers || []).forEach((m) => {
        if (m.email) regEmails.push(m.email.trim().toLowerCase());
        if (m.phone) regPhones.push(m.phone.replace(/[\s\-()]/g, ''));
      });

      for (const email of allEmails) {
        if (regEmails.includes(email)) {
          newErrors.duplicateError = `Email ${email} is already registered under team "${reg.formData?.teamName || 'another team'}".`;
          isValid = false;
          break;
        }
      }
      if (!isValid) break;

      for (const phone of allPhones) {
        if (regPhones.includes(phone)) {
          newErrors.duplicateError = `Phone number ${phone} is already registered under team "${reg.formData?.teamName || 'another team'}".`;
          isValid = false;
          break;
        }
      }
      if (!isValid) break;
    }

    setErrors(newErrors);
    return isValid;
  }, [formData, existingRegistrations]);

  /* --- Form Submit Handler --- */
  const handleSubmit = useCallback(
    async (e: FormEvent) => {
      e.preventDefault();
      setAlert(null);

      if (isRegistrationClosed) {
        setAlert({
          type: 'error',
          title: 'Registrations Closed',
          message: 'All 15 team slots have been filled.',
        });
        return;
      }

      if (!validate()) {
        setAlert({
          type: 'error',
          title: 'Validation failed',
          message: errors.duplicateError || 'Please correct the highlighted fields and try again.',
        });
        return;
      }

      setIsSubmitting(true);

      try {
        // 1. Submit to Firestore
        const firestoreRes = await submitRegistrationToFirestore(
          'sharkz-2026',
          'SharkZ',
          {
            leaderName: formData.leaderName,
            email: formData.email,
            phone: formData.phone,
            year: formData.year,
            branch: formData.branch,
            section: formData.section,
            teamName: formData.teamName,
            teamSize: formData.teamSize,
          },
          formData.teamMembers
        );

        // 2. Submit to Apps Script (Spreadsheet, Backup & Email service)
        submitFormToGAS(
          prepareFormData(
            formData.leaderName,
            formData.email,
            formData.phone,
            formData.branch,
            formData.section,
            formData.teamName,
            formData.teamSize,
            formData.teamMembers,
            'SharkZ',
            EVENT_CONFIG.description,
            'sharkz-2026',
            '1-SiRyWfFxQATg6mqPzzjuhlFlln9oyAxTCe5ITc52p8'
          )
        ).catch((gasErr) => console.warn('Apps Script sync warning:', gasErr));

        // Display Success Alert
        setAlert({
          type: 'success',
          title: 'REGISTRATION SUCCESSFUL',
          message: `Welcome to SharkZ! Your team "${formData.teamName}" has successfully secured a SharkZ registration slot.`,
          registrationData: {
            registrationId: firestoreRes.registrationId,
            ticketNumber: firestoreRes.ticketNumber,
            teamName: formData.teamName,
            teamSize: formData.teamSize,
          },
        });

        // Reset form after successful submission
        setFormData(initialFormData);
        setErrors({});
        setEmailVerified(false);
        setEmailVerifyError(null);
        setVerifiedUser(null);
        try { await signOutUser(); } catch { /* ignore */ }

        loadStats();
      } catch (error) {
        setAlert({
          type: 'error',
          title: 'Error',
          message: error instanceof Error ? error.message : 'An unexpected error occurred. Please try again.',
        });
      } finally {
        setIsSubmitting(false);
      }
    },
    [formData, validate, isRegistrationClosed, errors.duplicateError, loadStats]
  );

  return (
    <div className="registration-page">
      {/* --- Registrations Closed Overlay --- */}
      {!regStatusLoading && isRegistrationClosed && (
        <div className="reg-closed-overlay">
          <div className="reg-closed-popup">
            <div className="reg-closed-icon">🚫</div>
            <h2>Registration Closed</h2>
            <p>
              <strong>All 15 team slots have been filled.</strong>
              <br /><br />
              Thank you for your interest in SharkZ.
            </p>
            <div className="reg-closed-contact">
              <span>📧</span>
              <a href="mailto:csbs.vitb@gmail.com">csbs.vitb@gmail.com</a>
            </div>
          </div>
        </div>
      )}

      {/* --- Header --- */}
      <header className="event-header">
        <div className="event-badge">
          <span className="pulse-dot" />
          {regStatusLoading ? 'Checking status...' : isRegistrationClosed ? 'Registrations Closed' : 'Registrations Open'}
        </div>
        <h1>SharkZ</h1>
        <p><strong>{EVENT_CONFIG.tagline}</strong></p>
        <p style={{ marginTop: '0.5rem' }}>{EVENT_CONFIG.description}</p>
      </header>

      {/* --- Dynamic Capacity Slots Banner (Existing UI) --- */}
      <div className="slots-banner">
        <span className="slots-icon">🎟️</span>
        <span className="slots-text">
          {slotsLoading ? (
            <span>Loading slots...</span>
          ) : (
            <>
              <span className="slots-count">{registeredTeamsCount} / {EVENT_CONFIG.maxTeams}</span> Teams Registered
              ({registeredParticipantsCount} / {EVENT_CONFIG.maxParticipants} Participants) &bull;{' '}
              <span className="slots-count">{remainingTeamSlots}</span> Team Slots Remaining
            </>
          )}
        </span>
        <div className="slots-bar-track">
          <div
            className="slots-bar-fill"
            style={{ width: `${slotsPercent}%` }}
          />
        </div>
      </div>

      {/* --- Event Guidelines Section --- */}
      <div className="registration-card" style={{ marginBottom: '2rem' }}>
        <h2 className="card-title">📌 EVENT GUIDELINES</h2>
        
        <div style={{ display: 'grid', gap: '1rem', marginTop: '1.25rem', fontSize: '0.95rem', lineHeight: '1.6', color: 'var(--text-secondary)' }}>
          <div>
            <strong>Team Size:</strong> Each team must have <strong>3–4 members</strong>.
          </div>
          <div>
            <strong>Eligibility:</strong> Open to <strong>2nd & 3rd year CSBS students</strong>. Students from both years can form a combined team.
          </div>
          <div>
            <strong>Event Date:</strong> <strong>26 September 2026</strong>.
          </div>
          <div>
            <strong>Prototype:</strong> Teams must have a <strong>fully developed and functional prototype</strong> ready by the event date.
          </div>
          <div>
            <strong>Pitching & Evaluation:</strong> Only pitching and evaluation will be conducted on <strong>26th September</strong>. There will be <strong>no development time</strong> during the event.
          </div>
          <div>
            <strong>Pitch Focus:</strong> The pitch should mainly highlight the business model and revenue model, along with the problem, solution, target users, market potential, and scalability.
          </div>
          <div>
            <strong>Originality:</strong> Teams are expected to present an innovative and practical idea with real-world value.
          </div>
          <div>
            <strong>Registration:</strong> Slots will be allotted on a <strong>First Come, First Served (FCFS)</strong> basis.
          </div>
        </div>

        {/* Highlight Message */}
        <div style={{
          marginTop: '1.5rem',
          padding: '1rem 1.25rem',
          background: 'var(--bg-secondary, #f0f0ff)',
          borderLeft: '4px solid var(--primary, #2e3190)',
          borderRadius: '8px',
          fontWeight: 600,
          color: 'var(--primary, #2e3190)',
          fontStyle: 'italic',
        }}>
          “Come with a working prototype. Leave with a business worth pitching.”
        </div>
      </div>

      {/* --- Registration Form Card --- */}
      <div className="registration-card">
        <h2 className="card-title">Register Your Team</h2>
        <p className="card-subtitle">Fill in the details below to secure your SharkZ registration slot (FCFS)</p>

        {/* Alert Messages & Confirmation Ticket Modal */}
        {alert && (
          <div className={`alert alert-${alert.type}`}>
            <span className="alert-icon">
              {alert.type === 'success' ? '✅' : '⚠️'}
            </span>
            <div className="alert-content">
              <strong>{alert.title}</strong>
              <p>{alert.message}</p>

              {alert.type === 'success' && alert.registrationData && (
                <div className="registration-details" style={{ marginTop: '1rem' }}>
                  <div className="reg-detail-row">
                    <span className="reg-detail-label">Team Name</span>
                    <span className="reg-detail-value">{alert.registrationData.teamName}</span>
                  </div>
                  <div className="reg-detail-row">
                    <span className="reg-detail-label">Registration ID / Ticket</span>
                    <span className="reg-detail-value ticket-no">{alert.registrationData.ticketNumber}</span>
                  </div>
                  <div className="reg-detail-row">
                    <span className="reg-detail-label">Team Size</span>
                    <span className="reg-detail-value">{alert.registrationData.teamSize} Members</span>
                  </div>
                  <div className="reg-detail-row">
                    <span className="reg-detail-label">Event Date</span>
                    <span className="reg-detail-value">26 September 2026</span>
                  </div>
                  <div className="reg-detail-row">
                    <span className="reg-detail-label">Venue</span>
                    <span className="reg-detail-value">VIT Bhimavaram</span>
                  </div>
                  <p className="reg-detail-note" style={{ marginTop: '0.75rem' }}>
                    📧 Your team has successfully secured a SharkZ registration slot. Please save your Ticket Number ({alert.registrationData.ticketNumber}) for event day check-in.
                  </p>
                </div>
              )}
            </div>
            <button
              className="alert-dismiss"
              onClick={() => setAlert(null)}
              aria-label="Dismiss"
            >
              ×
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate>
          {/* --- Step 1: Team Leader Info --- */}
          <div className="form-section">
            <div className="section-label">
              <span className="section-icon">👤</span>
              Team Leader Info (Member 1)
            </div>

            {/* Google Verification */}
            {!emailVerified ? (
              <div className="google-auth-section">
                <p className="auth-prompt">Sign in with your college Google account to verify your identity</p>
                <button
                  type="button"
                  className="google-signin-btn"
                  onClick={handleVerifyEmail}
                  disabled={emailVerifying || isRegistrationClosed}
                >
                  {emailVerifying ? (
                    <>
                      <span className="verify-spinner" />
                      <span>Signing in...</span>
                    </>
                  ) : (
                    <>
                      <svg className="google-icon" viewBox="0 0 24 24" width="20" height="20">
                        <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4"/>
                        <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                        <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
                        <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
                      </svg>
                      <span>Sign in with Google</span>
                    </>
                  )}
                </button>
                {emailVerifyError && (
                  <span className="field-error" style={{ display: 'block', textAlign: 'center', marginTop: '0.5rem' }}>{emailVerifyError}</span>
                )}
                <p className="auth-domain-note">Only <strong>@vishnu.edu.in</strong> accounts are accepted</p>
              </div>
            ) : (
              <div className="verified-leader-section">
                <div className="verified-user-card">
                  <div className="verified-user-info">
                    {verifiedUser?.photoURL && (
                      <img src={verifiedUser.photoURL} alt="" className="verified-user-photo" referrerPolicy="no-referrer" />
                    )}
                    <div className="verified-user-details">
                      <span className="verified-user-name">{formData.leaderName}</span>
                      <span className="verified-user-email">{formData.email}</span>
                    </div>
                    <span className="verified-badge-inline">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                        <polyline points="22 4 12 14.01 9 11.01" />
                      </svg>
                      Verified
                    </span>
                  </div>
                  <button type="button" className="change-account-btn" onClick={handleResetVerification}>Change account</button>
                </div>

                <div className="verified-phone-section">
                  <div className="form-group">
                    <label htmlFor="phone">📞 Phone Number <span className="required">*</span></label>
                    <div className="phone-input-wrapper">
                      <span className="phone-prefix">+91</span>
                      <input
                        id="phone"
                        name="phone"
                        type="tel"
                        className={`form-input ${errors.phone ? 'error' : ''}`}
                        placeholder="Enter 10-digit mobile number"
                        value={formData.phone}
                        onChange={handleChange}
                        maxLength={10}
                      />
                    </div>
                    <span className="field-error">{errors.phone ?? ''}</span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {!emailVerified && (
            <div className="form-locked-notice">
              <span className="lock-icon">🔒</span>
              <span>Please verify your email above to unlock the registration form</span>
            </div>
          )}

          {/* Academic Year, Branch & Section for Leader */}
          <fieldset className="form-section" disabled={!emailVerified || isRegistrationClosed}>
            <div className="form-row two-col">
              <div className="form-group">
                <label htmlFor="year">Academic Year <span className="required">*</span></label>
                <div className="select-wrapper">
                  <select
                    id="year"
                    name="year"
                    className={`form-select ${errors.year ? 'error' : ''}`}
                    value={formData.year}
                    onChange={handleChange}
                  >
                    {ELIGIBLE_YEARS.map((y) => (
                      <option key={y} value={y}>{y}</option>
                    ))}
                  </select>
                </div>
                <span className="field-error">{errors.year ?? ''}</span>
              </div>

              <div className="form-group">
                <label htmlFor="branch">Branch <span className="required">*</span></label>
                <div className="select-wrapper">
                  <select
                    id="branch"
                    name="branch"
                    className={`form-select ${errors.branch ? 'error' : ''}`}
                    value={formData.branch}
                    onChange={handleChange}
                  >
                    {ELIGIBLE_BRANCHES.map((b) => (
                      <option key={b} value={b}>{b}</option>
                    ))}
                  </select>
                </div>
                <span className="field-error">{errors.branch ?? ''}</span>
              </div>
            </div>

            <div className="form-row">
              <div className="form-group">
                <label htmlFor="section">Section <span className="required">*</span></label>
                <div className="select-wrapper">
                  <select
                    id="section"
                    name="section"
                    className={`form-select ${errors.section ? 'error' : ''}`}
                    value={formData.section}
                    onChange={handleChange}
                  >
                    {SECTIONS.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
                <span className="field-error">{errors.section ?? ''}</span>
              </div>
            </div>
          </fieldset>

          {/* --- Step 2: Team Setup --- */}
          <fieldset className="form-section" disabled={!emailVerified || isRegistrationClosed}>
            <div className="section-label">
              <span className="section-icon">👥</span>
              Team Setup
            </div>

            <div className="form-row two-col">
              <div className="form-group">
                <label htmlFor="teamName">Team Name <span className="required">*</span></label>
                <input
                  id="teamName"
                  name="teamName"
                  type="text"
                  className={`form-input ${errors.teamName ? 'error' : ''}`}
                  placeholder="Enter your team name"
                  value={formData.teamName}
                  onChange={handleChange}
                />
                <span className="field-error">{errors.teamName ?? ''}</span>
              </div>

              {/* Requirement 3: Team Size options strictly ONLY 3 Members or 4 Members */}
              <div className="form-group">
                <label htmlFor="teamSize">Team Size <span className="required">*</span></label>
                <div className="select-wrapper">
                  <select
                    id="teamSize"
                    name="teamSize"
                    className="form-select"
                    value={formData.teamSize}
                    onChange={handleChange}
                  >
                    <option value={3}>3 Members</option>
                    <option value={4}>4 Members</option>
                  </select>
                </div>
              </div>
            </div>

            {errors.duplicateError && (
              <div className="form-row">
                <div className="form-group">
                  <span className="field-error" style={{ display: 'block' }}>{errors.duplicateError}</span>
                </div>
              </div>
            )}

            {/* Dynamic Team Members Fields */}
            {formData.teamMembers.length > 0 && (
              <div className="team-members-section">
                <div className="team-members-list">
                  {formData.teamMembers.map((member, idx) => (
                    <div className="team-member-card" key={idx} style={{ animationDelay: `${idx * 0.08}s` }}>
                      <div className="member-header">
                        <span className="member-number">{idx + 2}</span>
                        <span>Team Member {idx + 2}</span>
                      </div>

                      <div className="member-fields">
                        <div className="form-row">
                          <div className="form-group">
                            <label htmlFor={`member-name-${idx}`}>Full Name <span className="required">*</span></label>
                            <input
                              id={`member-name-${idx}`}
                              type="text"
                              className={`form-input ${errors.teamMembers?.[idx]?.name ? 'error' : ''}`}
                              placeholder={`Member ${idx + 2} full name`}
                              value={member.name}
                              onChange={(e) => handleMemberChange(idx, 'name', e.target.value)}
                            />
                            <span className="field-error">{errors.teamMembers?.[idx]?.name ?? ''}</span>
                          </div>
                        </div>

                        <div className="form-row two-col">
                          <div className="form-group">
                            <label htmlFor={`member-email-${idx}`}>Email <span className="required">*</span></label>
                            <input
                              id={`member-email-${idx}`}
                              type="email"
                              className={`form-input ${errors.teamMembers?.[idx]?.email ? 'error' : ''}`}
                              placeholder="member@vishnu.edu.in"
                              value={member.email}
                              onChange={(e) => handleMemberChange(idx, 'email', e.target.value)}
                            />
                            <span className="field-error">{errors.teamMembers?.[idx]?.email ?? ''}</span>
                          </div>

                          <div className="form-group">
                            <label htmlFor={`member-phone-${idx}`}>Phone <span className="required">*</span></label>
                            <input
                              id={`member-phone-${idx}`}
                              type="tel"
                              className={`form-input ${errors.teamMembers?.[idx]?.phone ? 'error' : ''}`}
                              placeholder="10-digit number"
                              value={member.phone}
                              onChange={(e) => handleMemberChange(idx, 'phone', e.target.value)}
                              maxLength={10}
                            />
                            <span className="field-error">{errors.teamMembers?.[idx]?.phone ?? ''}</span>
                          </div>
                        </div>

                        <div className="form-row two-col">
                          <div className="form-group">
                            <label htmlFor={`member-year-${idx}`}>Academic Year <span className="required">*</span></label>
                            <div className="select-wrapper">
                              <select
                                id={`member-year-${idx}`}
                                className={`form-select ${errors.teamMembers?.[idx]?.year ? 'error' : ''}`}
                                value={member.year}
                                onChange={(e) => handleMemberChange(idx, 'year', e.target.value)}
                              >
                                {ELIGIBLE_YEARS.map((y) => (
                                  <option key={y} value={y}>{y}</option>
                                ))}
                              </select>
                            </div>
                            <span className="field-error">{errors.teamMembers?.[idx]?.year ?? ''}</span>
                          </div>

                          <div className="form-group">
                            <label htmlFor={`member-branch-${idx}`}>Branch <span className="required">*</span></label>
                            <div className="select-wrapper">
                              <select
                                id={`member-branch-${idx}`}
                                className={`form-select ${errors.teamMembers?.[idx]?.branch ? 'error' : ''}`}
                                value={member.branch}
                                onChange={(e) => handleMemberChange(idx, 'branch', e.target.value)}
                              >
                                {ELIGIBLE_BRANCHES.map((b) => (
                                  <option key={b} value={b}>{b}</option>
                                ))}
                              </select>
                            </div>
                            <span className="field-error">{errors.teamMembers?.[idx]?.branch ?? ''}</span>
                          </div>
                        </div>

                        <div className="form-row">
                          <div className="form-group">
                            <label htmlFor={`member-section-${idx}`}>Section <span className="required">*</span></label>
                            <div className="select-wrapper">
                              <select
                                id={`member-section-${idx}`}
                                className={`form-select ${errors.teamMembers?.[idx]?.section ? 'error' : ''}`}
                                value={member.section}
                                onChange={(e) => handleMemberChange(idx, 'section', e.target.value)}
                              >
                                {SECTIONS.map((s) => (
                                  <option key={s} value={s}>{s}</option>
                                ))}
                              </select>
                            </div>
                            <span className="field-error">{errors.teamMembers?.[idx]?.section ?? ''}</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </fieldset>

          {/* --- Submit Section --- */}
          <div className="submit-section">
            <button
              type="submit"
              className="submit-btn"
              disabled={isSubmitting || !emailVerified || isRegistrationClosed}
            >
              {isSubmitting ? (
                <>
                  <span className="spinner" />
                  <span>Registering...</span>
                </>
              ) : (
                <span>Register Now</span>
              )}
            </button>
            <p className="submit-hint">
              Slots are allotted on a strict First Come, First Served (FCFS) basis.
            </p>
          </div>
        </form>
      </div>

      {/* --- Footer --- */}
      <footer className="registration-footer">
        <p>© 2026 CSBS Department · Vishnu Institute of Technology</p>
        <p className="registration-footer-query">
          For any queries, mail to{' '}
          <a href="mailto:csbs.vitb@gmail.com">csbs.vitb@gmail.com</a>
        </p>
      </footer>
    </div>
  );
}
