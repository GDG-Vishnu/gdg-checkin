import { DEFAULT_EVENT_CONFIG, extractSpreadsheetId } from '../config/eventConfig';
import type { EventConfig } from '../types/event';
import { getFirestoreDb } from './firebase';
import { getFirebaseCollections, isFirebaseConfigValid } from './firebaseConfig';

export const getDefaultEventConfig = (): EventConfig => ({ ...DEFAULT_EVENT_CONFIG });

export const fetchEventConfig = async (): Promise<EventConfig> => {
  const fallback = getDefaultEventConfig();
  if (!isFirebaseConfigValid() || !fallback.eventId) {
    return fallback;
  }

  try {
    const db = await getFirestoreDb();
    const { events } = getFirebaseCollections();
    const { doc, getDoc } = await import('firebase/firestore');
    const snap = await getDoc(doc(db, events, fallback.eventId));
    if (!snap.exists()) return fallback;

    const data = snap.data();
    return {
      ...fallback,
      eventId: (data.eventId as string) || fallback.eventId,
      eventName: (data.eventName as string) || fallback.eventName,
      eventDate: (data.eventDate as string) ?? fallback.eventDate,
      eventTime: (data.eventTime as string) ?? fallback.eventTime,
      venue: (data.venue as string) ?? fallback.venue,
      eventDescription: (data.eventDescription as string) ?? fallback.eventDescription,
      eventLogo: (data.eventLogo as string) ?? fallback.eventLogo,
      organizerName: (data.organizerName as string) || fallback.organizerName,
      registrationDataSource:
        data.registrationDataSource === 'google_sheets' ? 'google_sheets' : fallback.registrationDataSource,
      registrationCapacity:
        typeof data.registrationCapacity === 'number'
          ? data.registrationCapacity
          : fallback.registrationCapacity,
      spreadsheetUrl: (data.spreadsheetUrl as string) ?? fallback.spreadsheetUrl,
      spreadsheetId:
        extractSpreadsheetId((data.spreadsheetUrl as string) || (data.spreadsheetId as string)) ||
        fallback.spreadsheetId,
      sheetName: (data.sheetName as string) ?? fallback.sheetName,
    };
  } catch {
    return fallback;
  }
};

export const saveEventConfig = async (config: EventConfig): Promise<EventConfig> => {
  if (!isFirebaseConfigValid()) {
    throw new Error('Firebase is not configured. Update .env.local or configure Firebase first.');
  }
  if (!config.eventId.trim()) {
    throw new Error('An Event ID is required before saving event configuration.');
  }

  const db = await getFirestoreDb();
  const { events } = getFirebaseCollections();
  const { doc, setDoc } = await import('firebase/firestore');

  const payload: EventConfig = {
    ...config,
    eventId: config.eventId.trim(),
    eventName: config.eventName.trim(),
  };

  await setDoc(
    doc(db, events, payload.eventId),
    {
      ...payload,
      updatedAt: new Date().toISOString(),
    },
    { merge: true },
  );

  return payload;
};
