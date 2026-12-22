import type { BatchTicketResult, SendTicketResult } from '../types/attendance';
import type { EventConfig } from '../types/event';
import type { ParticipantRecord } from '../types/participant';
import { getFirestoreDb } from './firebase';
import { getFirebaseCollections, isFirebaseConfigValid } from './firebaseConfig';
import {
  getTicketBackendUrl,
  postToAppsScript,
  sendBatchTicketsGoogleSheets,
  sendTicketGoogleSheets,
} from './googleSheetsService';

const markFirebaseTicketSent = async (
  participant: ParticipantRecord,
  eventConfig: EventConfig,
  ticketNumber: string,
): Promise<void> => {
  if (!isFirebaseConfigValid() || !participant.registrationId) return;
  try {
    const db = await getFirestoreDb();
    const { registrations } = getFirebaseCollections();
    const { doc, setDoc } = await import('firebase/firestore');
    await setDoc(
      doc(db, registrations, participant.registrationId),
      {
        ticketNumber,
        ticketEmailSent: true,
        ticketSentAt: new Date().toISOString(),
        eventId: eventConfig.eventId || participant.eventId,
      },
      { merge: true },
    );
  } catch {
    // Non-fatal if registration collection is read-only
  }
};

export const sendTicketToParticipant = async (
  participant: ParticipantRecord,
  eventConfig: EventConfig,
  targetEmail?: string,
): Promise<SendTicketResult> => {
  const recipientEmail = (targetEmail || participant.email || '').trim();
  const ticketId = (participant.ticketNumber || '').trim();

  if (!recipientEmail) {
    return {
      sent: false,
      message: `No email address available for ${participant.name}.`,
    };
  }

  if (!ticketId) {
    return {
      sent: false,
      message: `Ticket ID is missing for ${participant.name}. Add a Ticket ID before sending.`,
    };
  }

  if (eventConfig.registrationDataSource === 'google_sheets') {
    return sendTicketGoogleSheets(participant, eventConfig, recipientEmail);
  }

  const endpoint = getTicketBackendUrl();
  if (!endpoint) {
    return {
      sent: false,
      message:
        'Ticket Apps Script URL is not configured. Set VITE_GOOGLE_APPS_SCRIPT_URL in .env.',
    };
  }

  const rowEventName = (participant.raw?.eventName as string) || eventConfig.eventName;
  const rowEventDate = (participant.raw?.eventDate as string) || eventConfig.eventDate;

  const res = await postToAppsScript<{
    status: string;
    message?: string;
  }>(
    {
      action: 'sendSingleTicket',
      mail: recipientEmail,
      name: participant.name,
      eventName: rowEventName,
      date: rowEventDate,
      time: eventConfig.eventTime,
      venue: eventConfig.venue,
      userId: ticketId,
    },
    endpoint,
  );

  if (res.status !== 'success') {
    return {
      sent: false,
      message: res.message || 'Failed to send ticket email.',
      recipientEmail,
      ticketNumber: ticketId,
    };
  }

  await markFirebaseTicketSent(participant, eventConfig, ticketId);

  return {
    sent: true,
    message: res.message || `Ticket sent to ${recipientEmail}.`,
    recipientEmail,
    ticketNumber: ticketId,
  };
};

export const sendEventTicketsBatch = async (
  participants: ParticipantRecord[],
  eventConfig: EventConfig,
  forceResend = false,
): Promise<BatchTicketResult> => {
  if (eventConfig.registrationDataSource === 'google_sheets') {
    return sendBatchTicketsGoogleSheets(eventConfig);
  }

  const endpoint = getTicketBackendUrl();
  if (!endpoint) {
    throw new Error(
      'Ticket Apps Script URL is not configured. Set VITE_GOOGLE_APPS_SCRIPT_URL in .env.',
    );
  }

  let sent = 0;
  let skipped = 0;
  let failed = 0;

  for (const participant of participants) {
    if (!participant.email || !participant.ticketNumber || (participant.ticketEmailSent && !forceResend)) {
      skipped += 1;
      continue;
    }

    try {
      const result = await sendTicketToParticipant(participant, eventConfig);
      if (result.sent) {
        sent += 1;
      } else {
        failed += 1;
      }
    } catch {
      failed += 1;
    }
  }

  return {
    sent,
    skipped,
    failed,
    total: participants.length,
    message: `Ticket dispatch complete for ${eventConfig.eventName}. Sent: ${sent}, Skipped: ${skipped}, Failed: ${failed}.`,
  };
};
