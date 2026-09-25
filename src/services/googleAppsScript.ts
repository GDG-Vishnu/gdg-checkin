// Google Apps Script Service
interface FormSubmissionData {
  leaderName: string;
  email: string;
  phone: string;
  branch: string;
  section: string;
  teamName: string;
  /** Total team size including team leader (e.g., 3 or 4) */
  teamSize: number;
  /** Additional team members (e.g., Member 2, Member 3, Member 4 for a team of 4) */
  teamMembers: Array<{
    name: string;
    email: string;
    phone: string;
    branch: string;
    section: string;
  }>;
  timestamp?: string;
  eventId?: string;
  spreadsheetId?: string;
  /** Optional — sent from dynamic event pages for email personalisation */
  eventName?: string;
  eventDescription?: string;
}

interface SubmissionResponse {
  success: boolean;
  message: string;
  data?: any;
}

/**
 * Get the Google Apps Script URL from environment variables
 */
const getGASUrl = (): string => {
  const url = import.meta.env.VITE_GOOGLE_APPS_SCRIPT_URL;
  if (!url) {
    throw new Error('Google Apps Script URL not configured');
  }
  return url;
};

/**
 * Submit form data to Google Apps Script
 * @param formData - Form data to submit
 * @returns Promise with submission response
 */
export const submitFormToGAS = async (
  formData: FormSubmissionData
): Promise<SubmissionResponse> => {
  try {
    const url = getGASUrl();
    
    // Add action + timestamp to the data
    const dataToSend = {
      action: 'REGISTER',
      ...formData,
      timestamp: new Date().toISOString(),
    };

    // POST with text/plain content-type to avoid CORS preflight
    // and redirect: follow so we get the real JSON response back
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain',
      },
      body: JSON.stringify(dataToSend),
      redirect: 'follow',
    });

    const text = await response.text();
    const result = JSON.parse(text);

    return {
      success: result.status === 'success' || result.success === true,
      message: result.message || 'Registration submitted successfully!',
      data: result.data,
    };
  } catch (error) {
    console.error('Error submitting form to Google Apps Script:', error);
    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : 'Failed to submit registration. Please try again.',
    };
  }
};

/**
 * Fetch registered slot count from the backend (GET_SLOTS)
 * Returns the total number of members registered.
 */
export const fetchRegisteredSlots = async (eventId?: string, spreadsheetId?: string): Promise<number> => {
  const stats = await fetchRegisteredStats(eventId, spreadsheetId);
  return stats.totalRegistered;
};

/**
 * Fetch live team and participant count directly from the Google Spreadsheet (GET_SLOTS).
 */
export const fetchRegisteredStats = async (
  eventId?: string,
  spreadsheetId?: string,
): Promise<{ totalRegistered: number; totalTeams: number }> => {
  try {
    const url = getGASUrl();
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({ action: 'GET_SLOTS', eventId, spreadsheetId }),
      redirect: 'follow',
    });
    const text = await response.text();
    const result = JSON.parse(text);
    if (result.status === 'success' && result.data) {
      const totalRegistered = Number(result.data.totalRegistered ?? 0);
      const totalTeams = Number(result.data.totalTeams ?? (totalRegistered > 0 ? Math.ceil(totalRegistered / 4) : 0));
      return { totalRegistered, totalTeams };
    }
    return { totalRegistered: 0, totalTeams: 0 };
  } catch {
    return { totalRegistered: 0, totalTeams: 0 };
  }
};

/**
 * Fetch all registrations directly from the Google Spreadsheet (GET_REGISTRATIONS).
 */
export const fetchRegistrationsFromGAS = async (
  eventId?: string,
  spreadsheetId?: string,
  eventName?: string,
): Promise<any[]> => {
  try {
    const url = getGASUrl();
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({ action: 'GET_REGISTRATIONS', eventId, spreadsheetId, eventName }),
      redirect: 'follow',
    });
    const text = await response.text();
    const result = JSON.parse(text);
    if (result.status === 'success' && Array.isArray(result.data)) {
      return result.data;
    }
    return [];
  } catch {
    return [];
  }
};

/* ===== Registration Status (Admin Start / Stop) ===== */

export interface RegistrationStatus {
  registrationOpen: boolean;
  changedBy: string;
  changedAt: string;
}

/**
 * Fetch the current registration open / closed status from the backend.
 */
export const getRegistrationStatus = async (): Promise<RegistrationStatus> => {
  const url = getGASUrl();
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain' },
    body: JSON.stringify({ action: 'GET_REGISTRATION_STATUS' }),
    redirect: 'follow',
  });
  const text = await response.text();
  const result = JSON.parse(text);
  if (result.status === 'success' && result.data) {
    return {
      registrationOpen: result.data.registrationOpen ?? true,
      changedBy: result.data.changedBy ?? '',
      changedAt: result.data.changedAt ?? '',
    };
  }
  // Default to open if we can't determine status
  return { registrationOpen: true, changedBy: '', changedAt: '' };
};

/**
 * Set the registration status (open / closed). Admin-only action.
 * @param open - true to open registrations, false to close them
 * @param adminEmail - email of the admin performing the action
 */
export const setRegistrationStatus = async (
  open: boolean,
  adminEmail: string,
): Promise<RegistrationStatus> => {
  const url = getGASUrl();
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain' },
    body: JSON.stringify({
      action: 'SET_REGISTRATION_STATUS',
      open,
      adminEmail,
    }),
    redirect: 'follow',
  });
  const text = await response.text();
  const result = JSON.parse(text);
  if (result.status === 'success' && result.data) {
    return {
      registrationOpen: result.data.registrationOpen ?? open,
      changedBy: result.data.changedBy ?? adminEmail,
      changedAt: result.data.changedAt ?? '',
    };
  }
  throw new Error(result.message || 'Failed to update registration status');
};

/**
 * Prepare form data for submission
 * Ensures all required fields are properly formatted
 */
export const prepareFormData = (
  leaderName: string,
  email: string,
  phone: string,
  branch: string,
  section: string,
  teamName: string,
  teamSize: number,
  teamMembers: Array<{ name: string; email: string; phone: string; branch: string; section: string }>,
  eventName?: string,
  eventDescription?: string,
  eventId?: string,
  spreadsheetId?: string,
): FormSubmissionData => {
  const data: FormSubmissionData = {
    leaderName: leaderName.trim(),
    email: email.trim().toLowerCase(),
    phone: phone.replace(/[\s\-()]/g, ''),
    branch,
    section,
    teamName: teamName.trim(),
    teamSize,
    teamMembers: teamMembers.map((member) => ({
      name: member.name.trim(),
      email: member.email.trim().toLowerCase(),
      phone: member.phone.replace(/[\s\-()]/g, ''),
      branch: member.branch,
      section: member.section,
    })),
  };
  if (eventName) data.eventName = eventName;
  if (eventDescription) data.eventDescription = eventDescription;
  if (eventId) data.eventId = eventId;
  if (spreadsheetId) data.spreadsheetId = spreadsheetId;
  return data;
};

/* ===== Ticket Verification (Admin QR Scanner) ===== */

export interface VerifyTicketResponse {
  status: 'success' | 'error';
  message: string;
  data?: {
    alreadyVerified?: boolean;
    ticketNumber?: string;
    registrationId?: string;
    teamName?: string;
    leaderName?: string;
    isVerified?: boolean;
  };
}

/**
 * Verify a ticket by scanning its QR code (ticket number).
 * Marks the registration as verified in the spreadsheet.
 */
export const verifyTicket = async (
  ticketNumber: string,
  eventId?: string,
  spreadsheetId?: string,
): Promise<VerifyTicketResponse> => {
  const url = getGASUrl();
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain' },
    body: JSON.stringify({ action: 'VERIFY_TICKET', ticketNumber, eventId, spreadsheetId }),
    redirect: 'follow',
  });
  const text = await response.text();
  return JSON.parse(text) as VerifyTicketResponse;
};

/**
 * Manually set verification status for a registration (admin only).
 */
export const setVerificationStatus = async (
  ticketNumber: string,
  verified: boolean,
  eventId?: string,
  spreadsheetId?: string,
): Promise<VerifyTicketResponse> => {
  const url = getGASUrl();
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain' },
    body: JSON.stringify({ action: 'SET_VERIFICATION', ticketNumber, verified, eventId, spreadsheetId }),
    redirect: 'follow',
  });
  const text = await response.text();
  return JSON.parse(text) as VerifyTicketResponse;
};

// ============================================================================
// QR Code Email Service
// ============================================================================

export interface SendQREmailsResponse {
  status: string;
  success: boolean;
  message: string;
  data: {
    sent: number;
    skipped: number;
    failed: number;
    total: number;
    message: string;
  };
}

/**
 * Trigger the backend to generate QR codes and email them to all registrations.
 * Only processes rows that haven't already received a QR email.
 *
 * @param forceResend  If true, resend to ALL registrations (even those already sent)
 */
export const sendQREmails = async (
  forceResend = false,
  eventId?: string,
  spreadsheetId?: string,
  eventName?: string,
): Promise<SendQREmailsResponse> => {
  const url = getGASUrl();
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain' },
    body: JSON.stringify({ action: 'SEND_QR_EMAILS', forceResend, eventId, spreadsheetId, eventName }),
    redirect: 'follow',
  });
  const text = await response.text();
  return JSON.parse(text) as SendQREmailsResponse;
};

export interface SendQREmailSingleResponse {
  status: string;
  message: string;
  data?: {
    ticketNumber?: string;
    teamName?: string;
    sent?: number;
    total?: number;
    alreadySent?: boolean;
  };
}

/**
 * Send QR email to a single team (or specific team member) by ticket number.
 */
export const sendQREmailSingle = async (
  ticketNumber: string,
  forceResend = true,
  eventId?: string,
  spreadsheetId?: string,
  eventName?: string,
  targetEmail?: string,
): Promise<SendQREmailSingleResponse> => {
  const url = getGASUrl();
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain' },
    body: JSON.stringify({
      action: 'SEND_QR_EMAIL_SINGLE',
      ticketNumber,
      forceResend,
      eventId,
      spreadsheetId,
      eventName,
      targetEmail,
    }),
    redirect: 'follow',
  });
  const text = await response.text();
  return JSON.parse(text) as SendQREmailSingleResponse;
};

/**
 * Reset all QR Code columns to empty (Pending) in the spreadsheet.
 */
export const resetQRStatus = async (
  eventId?: string,
  spreadsheetId?: string,
): Promise<{ status: string; message: string }> => {
  const url = getGASUrl();
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain' },
    body: JSON.stringify({
      action: 'RESET_QR_STATUS',
      eventId,
      spreadsheetId,
    }),
    redirect: 'follow',
  });
  const text = await response.text();
  return JSON.parse(text);
};
