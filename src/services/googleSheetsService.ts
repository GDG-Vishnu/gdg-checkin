import { extractSpreadsheetGid, extractSpreadsheetId } from '../config/eventConfig';
import type { AuthUser } from '../types/auth';
import type {
  BatchTicketResult,
  CheckInMethod,
  CheckInResult,
  SendTicketResult,
} from '../types/attendance';
import type { EventConfig } from '../types/event';
import type { ParticipantMember, ParticipantRecord } from '../types/participant';
import { getFirestoreDb } from './firebase';
import { getFirebaseCollections, isFirebaseConfigValid } from './firebaseConfig';
import { checkInParticipantFirebase, undoCheckInFirebase } from './firebaseService';

// Tracks whether the deployed Apps Script supports getRegistrations/verifyTicket
let appsScriptSupportsSheetApi: boolean | null = null;

export const getTicketBackendUrl = (): string => {
  return (
    import.meta.env.VITE_TICKET_API_URL ||
    import.meta.env.VITE_GOOGLE_APPS_SCRIPT_URL ||
    ''
  ).trim();
};

const getAppsScriptUrl = (): string => {
  const url = (import.meta.env.VITE_GOOGLE_APPS_SCRIPT_URL ?? '').trim();
  if (!url) {
    throw new Error(
      'Google Apps Script URL (VITE_GOOGLE_APPS_SCRIPT_URL) is not configured in .env.',
    );
  }
  return url;
};

export const isGoogleSheetsConfigured = (): boolean => {
  return Boolean(
    (import.meta.env.VITE_GOOGLE_APPS_SCRIPT_URL ?? '').trim() ||
      extractSpreadsheetId(
        import.meta.env.VITE_GOOGLE_SHEET_URL || import.meta.env.VITE_GOOGLE_SHEET_ID,
      ),
  );
};

const resolveSpreadsheetId = (eventConfig: EventConfig): string => {
  return extractSpreadsheetId(eventConfig.spreadsheetUrl || eventConfig.spreadsheetId);
};

export const postToAppsScript = async <T>(
  payload: Record<string, unknown>,
  overrideUrl?: string,
): Promise<T> => {
  const url = overrideUrl || getAppsScriptUrl();
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain' },
    body: JSON.stringify(payload),
    redirect: 'follow',
  });
  const text = await response.text();
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error('Invalid response received from Apps Script backend.');
  }
};

const formatTimestampVal = (val: unknown): string | null => {
  if (!val) return null;
  if (typeof val === 'string') return val;
  if (typeof val === 'number') return new Date(val).toISOString();
  if (val instanceof Date) return val.toISOString();
  if (typeof val === 'object' && val !== null && 'toDate' in val) {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (
    typeof val === 'object' &&
    val !== null &&
    'seconds' in val &&
    typeof (val as { seconds: unknown }).seconds === 'number'
  ) {
    return new Date((val as { seconds: number }).seconds * 1000).toISOString();
  }
  return null;
};

const findFieldByAliases = (row: Record<string, unknown>, aliases: string[]): string => {
  const entries = Object.entries(row);
  for (const alias of aliases) {
    const normalizedAlias = alias.toLowerCase().replace(/[^a-z0-9]/g, '');
    for (const [key, val] of entries) {
      const normalizedKey = key.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (normalizedKey === normalizedAlias && val !== undefined && val !== null) {
        const str = String(val).trim();
        if (str) return str;
      }
    }
  }
  return '';
};

const loadFirestoreAttendanceMap = async (
  eventId: string,
): Promise<Map<string, Record<string, unknown>>> => {
  const map = new Map<string, Record<string, unknown>>();
  if (!isFirebaseConfigValid() || !eventId.trim()) return map;
  try {
    const db = await getFirestoreDb();
    const { attendance } = getFirebaseCollections();
    const { collection, getDocs, query, where } = await import('firebase/firestore');
    const snap = await getDocs(
      query(collection(db, attendance), where('eventId', '==', eventId.trim())),
    );
    snap.docs.forEach((d) => {
      const data = d.data();
      const key =
        ((data.registrationId as string) || (data.participantId as string) || d.id).toLowerCase();
      map.set(key, data);
    });
  } catch {
    // Non-fatal fallback
  }
  return map;
};

const normalizeRawRows = (
  rows: unknown[],
  eventConfig: EventConfig,
  attendanceMap: Map<string, Record<string, unknown>>,
): ParticipantRecord[] => {
  return rows.map((rawItem, index) => {
    const row = (rawItem && typeof rawItem === 'object' ? rawItem : {}) as Record<string, unknown>;
    const rawMembers = Array.isArray(row.members) ? (row.members as ParticipantMember[]) : [];
    const firstMember =
      rawMembers.length > 0 && typeof rawMembers[0] === 'object'
        ? (rawMembers[0] as unknown as Record<string, unknown>)
        : {};
    const merged = { ...firstMember, ...row };

    const name =
      findFieldByAliases(merged, ['name', 'participantName', 'fullName', 'leaderName']) ||
      'Unnamed Participant';
    const email = findFieldByAliases(merged, ['email', 'mail', 'emailAddress']).toLowerCase();

    const explicitTicketId = findFieldByAliases(merged, [
      'ticketId',
      'ticket_id',
      'ticketNumber',
      'ticket_no',
      'userId',
      'user_id',
      'passId',
    ]);
    const passId = explicitTicketId || email;
    const registrationId =
      explicitTicketId ||
      findFieldByAliases(merged, ['registrationId', 'registration_id', 'regId', 'id']) ||
      email ||
      `ROW-${index + 1}`;

    const attDoc =
      attendanceMap.get(registrationId.toLowerCase()) ||
      attendanceMap.get(passId.toLowerCase()) ||
      attendanceMap.get(email);

    const sheetVerified =
      merged.isVerified === true ||
      String(merged.verified ?? '').toLowerCase() === 'true' ||
      String(merged.attendance ?? '').toLowerCase() === 'yes' ||
      String(merged.attendance ?? '').toLowerCase() === 'attended' ||
      String(merged.checkInStatus ?? '').toLowerCase() === 'checked_in';

    const isCheckedIn = attDoc ? attDoc.status === 'checked_in' : sheetVerified;

    const mobileNumber = findFieldByAliases(merged, ['mobileNumber', 'phone', 'phoneNumber', 'mobile']);
    const department = findFieldByAliases(merged, ['department', 'branch', 'dept']);
    const rollNumber = findFieldByAliases(merged, [
      'rollNumber',
      'rollNo',
      'regNo',
      'studentId',
      'registerNumber',
    ]).toUpperCase();
    const eventDate = findFieldByAliases(merged, ['eventDate', 'date']);
    const rowEventName = findFieldByAliases(merged, ['eventName']) || eventConfig.eventName;
    const sheetStatus = findFieldByAliases(merged, ['status']);
    const mailSentFlag =
      Boolean(merged.qrEmailSent) || /mail sent|sent/i.test(sheetStatus);

    const members: ParticipantMember[] =
      rawMembers.length > 0
        ? rawMembers
        : [{ name, email, phone: mobileNumber, branch: department, isLeader: true }];

    return {
      serialNumber: index + 1,
      participantId: registrationId,
      registrationId,
      ticketNumber: passId,
      teamName: findFieldByAliases(merged, ['teamName']) || undefined,
      teamSize: Number(merged.teamSize ?? members.length) || 1,
      members,
      qrToken: passId,
      ticketEmailSent: mailSentFlag,
      ticketSentAt: findFieldByAliases(merged, ['ticketSentAt']) || null,
      eventId: findFieldByAliases(merged, ['eventId']) || eventConfig.eventId,
      name,
      rollNumber,
      email,
      mobileNumber,
      collegeName: findFieldByAliases(merged, ['collegeName', 'college', 'institution']),
      department,
      academicYear: findFieldByAliases(merged, ['academicYear', 'year', 'yearOfStudy']),
      registrationDate:
        eventDate || findFieldByAliases(merged, ['registrationDate', 'timestamp', 'submittedAt']),
      checkInStatus: isCheckedIn ? 'checked_in' : 'pending',
      checkInTime:
        formatTimestampVal(attDoc?.checkedInAt) ||
        findFieldByAliases(merged, ['checkInTime', 'checkedInAt']) ||
        null,
      checkedInByUid:
        (attDoc?.checkedInByUid as string) ||
        findFieldByAliases(merged, ['checkedInByUid']) ||
        null,
      checkedInByName:
        (attDoc?.checkedInByName as string) ||
        findFieldByAliases(merged, ['checkedInByName', 'checkedInBy']) ||
        null,
      checkInMethod: null,
      raw: { ...row, eventName: rowEventName, eventDate, status: sheetStatus },
    };
  });
};

/**
 * Direct read-only fetch via Google Visualization (gviz/tq) when Apps Script only
 * exposes ticket-mailer actions.
 */
const fetchViaGviz = async (eventConfig: EventConfig): Promise<Record<string, unknown>[]> => {
  const spreadsheetId = resolveSpreadsheetId(eventConfig);
  if (!spreadsheetId) {
    throw new Error('Google Spreadsheet URL / ID is not configured in .env.');
  }

  const gid = extractSpreadsheetGid(eventConfig.spreadsheetUrl);
  const params = new URLSearchParams({ tqx: 'out:json' });
  if (gid) {
    params.set('gid', gid);
  } else if (eventConfig.sheetName) {
    params.set('sheet', eventConfig.sheetName);
  }

  const url = `https://docs.google.com/spreadsheets/d/${spreadsheetId}/gviz/tq?${params.toString()}`;
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Unable to read Google Spreadsheet (HTTP ${response.status}).`);
  }

  const text = await response.text();
  const match = text.match(/google\.visualization\.Query\.setResponse\(([\s\S]*)\);?\s*$/);
  if (!match || !match[1]) {
    throw new Error(
      'Spreadsheet is private or inaccessible. Share it as "Anyone with the link (Viewer)" or enable getRegistrations in Apps Script.',
    );
  }

  const parsed = JSON.parse(match[1]) as {
    status?: string;
    errors?: Array<{ detailed_message?: string; message?: string }>;
    table?: {
      cols?: Array<{ label?: string; id?: string }>;
      rows?: Array<{ c?: Array<{ v?: unknown; f?: string } | null> }>;
    };
  };

  if (parsed.status === 'error') {
    const errMsg = parsed.errors?.[0]?.detailed_message || parsed.errors?.[0]?.message;
    throw new Error(errMsg || 'Google Spreadsheet query returned an error.');
  }

  const cols = parsed.table?.cols ?? [];
  const rows = parsed.table?.rows ?? [];

  return rows
    .map((r) => {
      const obj: Record<string, unknown> = {};
      (r.c ?? []).forEach((cell, idx) => {
        const header = (cols[idx]?.label || cols[idx]?.id || `col_${idx}`).trim();
        let val = '';
        if (cell) {
          if (cell.f !== undefined && cell.f !== null) {
            val = String(cell.f);
          } else if (cell.v instanceof Date) {
            val = cell.v.toISOString();
          } else if (cell.v !== undefined && cell.v !== null) {
            val = String(cell.v);
          }
        }
        obj[header] = val;
      });
      return obj;
    })
    .filter((obj) => Object.values(obj).some((v) => String(v ?? '').trim() !== ''));
};

const buildGeneratedTicketId = (
  eventName: string,
  participant: ParticipantRecord,
): string => {
  const code =
    eventName
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 6) || 'EVT';
  const idPart =
    (participant.rollNumber || participant.email.split('@')[0] || 'USER')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(-4) || '0001';
  return `GDG-${code}-${idPart}-${participant.serialNumber}`;
};

const probeAppsScriptCapabilities = async (): Promise<boolean> => {
  if (appsScriptSupportsSheetApi !== null) return appsScriptSupportsSheetApi;
  const url = (import.meta.env.VITE_GOOGLE_APPS_SCRIPT_URL ?? '').trim();
  if (!url) {
    appsScriptSupportsSheetApi = false;
    return false;
  }
  try {
    const res = await fetch(url, { redirect: 'follow' });
    const data = (await res.json()) as { supportsSheetSync?: boolean };
    appsScriptSupportsSheetApi = data.supportsSheetSync === true;
  } catch {
    appsScriptSupportsSheetApi = false;
  }
  return appsScriptSupportsSheetApi;
};

export const fetchGoogleSheetsParticipants = async (
  eventConfig: EventConfig,
): Promise<ParticipantRecord[]> => {
  const spreadsheetId = resolveSpreadsheetId(eventConfig);
  const attendanceMap = await loadFirestoreAttendanceMap(eventConfig.eventId);

  const supportsSheetApi = await probeAppsScriptCapabilities();
  if (supportsSheetApi) {
    const res = await postToAppsScript<{ status: string; message?: string; data?: unknown[] }>({
      action: 'getRegistrations',
      eventId: eventConfig.eventId,
      spreadsheetId,
      spreadsheetUrl: eventConfig.spreadsheetUrl || '',
      sheetName: eventConfig.sheetName,
      eventName: eventConfig.eventName,
    });

    if (res.status === 'success' && Array.isArray(res.data)) {
      return normalizeRawRows(res.data, eventConfig, attendanceMap);
    }
    throw new Error(res.message || 'Failed to retrieve participants from Apps Script.');
  }

  const gvizRows = await fetchViaGviz(eventConfig);
  return normalizeRawRows(gvizRows, eventConfig, attendanceMap);
};

export const checkInParticipantGoogleSheets = async (
  participant: ParticipantRecord,
  eventConfig: EventConfig,
  actor: AuthUser,
  method: CheckInMethod,
): Promise<CheckInResult> => {
  const ticketId = (participant.ticketNumber || participant.email || '').trim();
  if (!ticketId) {
    return {
      outcome: 'error',
      message: 'Cannot check in: Pass / Ticket ID is missing for this participant.',
    };
  }

  const supportsSheetApi = await probeAppsScriptCapabilities();
  if (supportsSheetApi) {
    const spreadsheetId = resolveSpreadsheetId(eventConfig);
    const res = await postToAppsScript<{
      status: string;
      message?: string;
      data?: Record<string, unknown>;
    }>({
      action: 'verifyTicket',
      ticketId,
      ticketNumber: ticketId,
      registrationId: participant.registrationId,
      eventId: eventConfig.eventId,
      eventName: eventConfig.eventName,
      spreadsheetId,
      spreadsheetUrl: eventConfig.spreadsheetUrl || '',
      sheetName: eventConfig.sheetName,
      checkedInByUid: actor.uid,
      checkedInByName: actor.displayName,
      method,
    });

    if (res.status === 'success') {
      return {
        outcome: res.data?.alreadyVerified ? 'already_checked_in' : 'success',
        message: res.data?.alreadyVerified ? 'Already Checked In' : 'Check-in Successful',
        participant: {
          participantId: participant.participantId,
          registrationId: ticketId,
          name: participant.name,
          rollNumber: participant.rollNumber,
          checkInTime: (res.data?.checkedInAt as string) || new Date().toISOString(),
          checkedInByName: (res.data?.checkedInByName as string) || actor.displayName,
        },
      };
    }

    return {
      outcome: 'error',
      message: res.message || 'Check-in failed in Google Sheets.',
    };
  }

  // Fallback: record attendance atomically in Firestore (`gdg-tickets`)
  return checkInParticipantFirebase(participant, actor, method);
};

export const setVerificationGoogleSheets = async (
  participant: ParticipantRecord,
  verified: boolean,
  eventConfig: EventConfig,
  actor: AuthUser,
): Promise<void> => {
  const ticketId = (participant.ticketNumber || participant.email || '').trim();
  if (!ticketId) {
    throw new Error('Ticket ID is missing for this participant.');
  }

  const supportsSheetApi = await probeAppsScriptCapabilities();
  if (supportsSheetApi) {
    const spreadsheetId = resolveSpreadsheetId(eventConfig);
    const res = await postToAppsScript<{ status: string; message?: string }>({
      action: 'setVerification',
      ticketId,
      ticketNumber: ticketId,
      registrationId: participant.registrationId,
      verified,
      eventId: eventConfig.eventId,
      spreadsheetId,
      spreadsheetUrl: eventConfig.spreadsheetUrl || '',
      sheetName: eventConfig.sheetName,
      checkedInByUid: actor.uid,
      checkedInByName: actor.displayName,
    });
    if (res.status === 'success') return;
    throw new Error(res.message || 'Failed to update verification status in spreadsheet.');
  }

  if (verified) {
    await checkInParticipantFirebase(participant, actor, 'manual');
  } else {
    await undoCheckInFirebase(participant, actor);
  }
};

export const undoCheckInGoogleSheets = async (
  participant: ParticipantRecord,
  eventConfig: EventConfig,
  actor?: AuthUser,
): Promise<void> => {
  if (!actor) throw new Error('Authorized user is required.');
  await setVerificationGoogleSheets(participant, false, eventConfig, actor);
};

export const sendTicketGoogleSheets = async (
  participant: ParticipantRecord,
  eventConfig: EventConfig,
  targetEmail?: string,
): Promise<SendTicketResult> => {
  const emailToUse = (targetEmail || participant.email || '').trim();
  const rowEventName = (participant.raw?.eventName as string) || eventConfig.eventName;
  const rowEventDate = (participant.raw?.eventDate as string) || eventConfig.eventDate;
  const rawTicket = (participant.ticketNumber || '').trim();
  const ticketId =
    rawTicket && rawTicket.toLowerCase() !== emailToUse.toLowerCase()
      ? rawTicket
      : buildGeneratedTicketId(rowEventName, participant);

  if (!emailToUse) {
    return { sent: false, message: `Email is missing for ${participant.name}.` };
  }

  const spreadsheetId = resolveSpreadsheetId(eventConfig);
  const res = await postToAppsScript<{
    status: string;
    message?: string;
    ticketId?: string;
  }>({
    action: 'sendSingleTicket',
    mail: emailToUse,
    name: participant.name,
    eventName: rowEventName,
    date: rowEventDate,
    time: eventConfig.eventTime,
    venue: eventConfig.venue,
    userId: ticketId,
    ticketId,
    sheetName: eventConfig.sheetName,
    spreadsheetUrl: eventConfig.spreadsheetUrl || '',
    spreadsheetId,
  });

  const confirmedTicketId = res.ticketId || ticketId;
  return {
    sent: res.status === 'success',
    message:
      res.message ||
      (res.status === 'success'
        ? `Ticket (${confirmedTicketId}) sent to ${emailToUse}`
        : 'Failed to send ticket.'),
    recipientEmail: emailToUse,
    ticketNumber: confirmedTicketId,
  };
};

export const sendBatchTicketsGoogleSheets = async (
  eventConfig: EventConfig,
): Promise<BatchTicketResult> => {
  const spreadsheetId = resolveSpreadsheetId(eventConfig);
  const res = await postToAppsScript<{
    status: string;
    message?: string;
    summary?: {
      success?: number;
      failed?: number;
    };
  }>({
    action: 'sendTicketsFromSheet',
    sheetName: eventConfig.sheetName,
    eventName: eventConfig.eventName,
    eventDate: eventConfig.eventDate,
    venue: eventConfig.venue,
    time: eventConfig.eventTime,
    spreadsheetUrl: eventConfig.spreadsheetUrl || '',
    spreadsheetId,
  });

  if (res.status !== 'success') {
    throw new Error(res.message || 'Failed to send event tickets.');
  }

  const sent = Number(res.summary?.success ?? 0);
  const failed = Number(res.summary?.failed ?? 0);

  return {
    sent,
    skipped: 0,
    failed,
    total: sent + failed,
    message: res.message || `Bulk tickets processed (Sent: ${sent}, Failed: ${failed}).`,
  };
};
