import type { AuthUser } from '../types/auth';
import type { CheckInMethod, CheckInResult } from '../types/attendance';
import type { EventConfig } from '../types/event';
import type { ParticipantRecord } from '../types/participant';
import {
  checkInParticipantFirebase,
  undoCheckInFirebase,
} from './firebaseService';
import {
  checkInParticipantGoogleSheets,
  setVerificationGoogleSheets,
  undoCheckInGoogleSheets,
} from './googleSheetsService';

export interface ParsedQRPayload {
  token: string;
  eventId?: string;
}

/**
 * Formats an ISO timestamp, Date, or Firestore Timestamp into Indian Standard Time (IST).
 * Always returns a plain string safe for React rendering.
 */
export const formatIST = (value: unknown): string => {
  if (!value) return '—';
  let resolved: string | number | Date;
  if (typeof value === 'object' && value !== null && 'toDate' in value) {
    resolved = (value as { toDate: () => Date }).toDate();
  } else if (
    typeof value === 'object' &&
    value !== null &&
    'seconds' in value &&
    typeof (value as { seconds: unknown }).seconds === 'number'
  ) {
    resolved = new Date((value as { seconds: number }).seconds * 1000);
  } else if (value instanceof Date || typeof value === 'string' || typeof value === 'number') {
    resolved = value;
  } else {
    return '—';
  }

  const date = resolved instanceof Date ? resolved : new Date(resolved);
  if (Number.isNaN(date.getTime())) {
    return typeof resolved === 'string' ? resolved : '—';
  }
  return (
    new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(date) + ' IST'
  );
};

/**
 * Parses a scanned QR string. Supports raw registration/ticket tokens
 * as well as JSON payloads `{ registrationId, eventId }`.
 */
export const parseQRCodePayload = (rawText: string): ParsedQRPayload | null => {
  const trimmed = rawText.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      const token =
        (typeof parsed.registrationId === 'string' && parsed.registrationId) ||
        (typeof parsed.ticketNumber === 'string' && parsed.ticketNumber) ||
        (typeof parsed.participantId === 'string' && parsed.participantId) ||
        (typeof parsed.id === 'string' && parsed.id) ||
        '';
      if (!token.trim()) return null;
      return {
        token: token.trim(),
        eventId: typeof parsed.eventId === 'string' ? parsed.eventId.trim() : undefined,
      };
    } catch {
      return { token: trimmed };
    }
  }

  return { token: trimmed };
};

export const findParticipantByQR = (
  participants: ParticipantRecord[],
  payload: ParsedQRPayload,
  activeEventId: string,
): { participant?: ParticipantRecord; wrongEvent?: boolean } => {
  if (payload.eventId && activeEventId && payload.eventId !== activeEventId) {
    return { wrongEvent: true };
  }

  const target = payload.token.trim().toLowerCase();
  if (!target) return {};

  // Match against Ticket ID / QR Pass ID (or email fallback if sheet has no Ticket ID column)
  const match = participants.find((p) => {
    const ticketId = (p.ticketNumber || '').trim().toLowerCase();
    const qrToken = (p.qrToken || '').trim().toLowerCase();
    const email = (p.email || '').trim().toLowerCase();
    return ticketId === target || qrToken === target || (Boolean(email) && email === target);
  });

  if (!match) return {};

  if (match.eventId && activeEventId && match.eventId !== activeEventId) {
    return { wrongEvent: true };
  }

  return { participant: match };
};

export const performCheckIn = async (
  participant: ParticipantRecord,
  eventConfig: EventConfig,
  actor: AuthUser,
  method: CheckInMethod,
): Promise<CheckInResult> => {
  if (participant.checkInStatus === 'checked_in') {
    return {
      outcome: 'already_checked_in',
      message: 'Already Checked In',
      participant: {
        participantId: participant.participantId,
        registrationId: participant.registrationId,
        name: participant.name,
        rollNumber: participant.rollNumber,
        checkInTime: participant.checkInTime,
        checkedInByName: participant.checkedInByName,
      },
    };
  }

  if (eventConfig.registrationDataSource === 'google_sheets') {
    return checkInParticipantGoogleSheets(participant, eventConfig, actor, method);
  }

  return checkInParticipantFirebase(participant, actor, method);
};

export const undoCheckIn = async (
  participant: ParticipantRecord,
  eventConfig: EventConfig,
  actor: AuthUser,
): Promise<void> => {
  if (actor.role !== 'super_admin') {
    throw new Error('Only Super Admins can undo a check-in.');
  }
  if (eventConfig.registrationDataSource === 'google_sheets') {
    return undoCheckInGoogleSheets(participant, eventConfig, actor);
  }
  return undoCheckInFirebase(participant, actor);
};

export const toggleParticipantVerification = async (
  participant: ParticipantRecord,
  verified: boolean,
  eventConfig: EventConfig,
  actor: AuthUser,
): Promise<void> => {
  if (eventConfig.registrationDataSource === 'google_sheets') {
    return setVerificationGoogleSheets(participant, verified, eventConfig, actor);
  }
  if (verified) {
    await checkInParticipantFirebase(participant, actor, 'manual');
  } else {
    await undoCheckInFirebase(participant, actor);
  }
};
