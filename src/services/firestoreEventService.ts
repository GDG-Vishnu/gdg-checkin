/**
 * Firestore Event & Registration Service
 * Reads dynamic event data and saves registrations directly in
 * THIS website's configured Firebase project (csbs-events-2).
 */
import { getFirebaseApp } from './firebase';
import type { EventConfig, FormFieldConfig, RegistrationSubmission } from '../types/event';
import type { Firestore } from 'firebase/firestore';

let db: Firestore | null = null;

const getFirestoreDb = async (): Promise<Firestore> => {
  if (!db) {
    const { getFirestore } = await import('firebase/firestore');
    db = getFirestore(await getFirebaseApp());
  }
  return db;
};

/** Default form fields fallback if an event has no explicit formFields configuration */
export const DEFAULT_FORM_FIELDS: FormFieldConfig[] = [
  {
    id: 'leaderName',
    label: 'Full Name / Team Leader',
    type: 'text',
    required: true,
    placeholder: 'Enter full name',
  },
  {
    id: 'email',
    label: 'Email Address',
    type: 'email',
    required: true,
    placeholder: 'yourname@vishnu.edu.in',
    helpText: 'Official college email preferred',
  },
  {
    id: 'phone',
    label: 'Phone Number',
    type: 'tel',
    required: true,
    placeholder: '10-digit mobile number',
  },
  {
    id: 'branch',
    label: 'Branch',
    type: 'select',
    required: true,
    options: ['CS & BS', 'CSE', 'IT', 'ECE', 'EEE', 'ME', 'CE', 'AIML', 'AIDS'],
  },
  {
    id: 'section',
    label: 'Section',
    type: 'select',
    required: true,
    options: ['A', 'B', 'C', 'D'],
  },
];

/**
 * Normalizes raw Firestore document data into a clean EventConfig object.
 */
const normalizeEventData = (id: string, data: Record<string, any>): EventConfig => {
  const maxTeamSize = Number(data.maxTeamSize ?? data.teamSize ?? 1);
  const minTeamSize = Number(data.minTeamSize ?? 1);

  return {
    id: data.id || data.eventId || id,
    eventId: data.eventId || data.id || id,
    eventName: data.eventName || data.name || 'CSBS Event',
    tagline: data.tagline || data.subtitle || '',
    eventDescription: data.eventDescription || data.description || '',
    date: data.date || data.eventDate || 'March 4–5, 2026',
    time: data.time || data.eventTime || '09:00 AM IST',
    venue: data.venue || data.location || 'C Block, VIT Campus',
    bannerUrl: data.bannerUrl || data.image || data.banner || '',
    totalSlots: Number(data.totalSlots || 500),
    minTeamSize,
    maxTeamSize,
    teamSize: maxTeamSize,
    registrationOpen: data.registrationOpen !== false && data.status !== 'closed' && data.status !== 'cancelled',
    status: data.status || (data.registrationOpen === false ? 'closed' : 'open'),
    registrationDeadline: data.registrationDeadline || data.deadline || '',
    rules: Array.isArray(data.rules) ? data.rules : (data.rules ? [String(data.rules)] : []),
    formFields: Array.isArray(data.formFields) && data.formFields.length > 0 ? data.formFields : DEFAULT_FORM_FIELDS,
    spreadsheetId: data.spreadsheetId || '',
    createdAt: data.createdAt || new Date().toISOString(),
    isActive: data.isActive !== false,
  };
};

/**
 * Fetch a single event by ID from Firestore (csbs-events-2).
 * Checks doc ID directly, then queries by `id` or `eventId` field.
 */
export const getEventFromFirestore = async (eventId: string): Promise<EventConfig | null> => {
  try {
    const firestore = await getFirestoreDb();
    const { doc, getDoc, collection, query, where, getDocs } = await import('firebase/firestore');

    const cleanId = eventId.trim();

    // 1. Try direct doc lookup by ID
    const docRef = doc(firestore, 'events', cleanId);
    const docSnap = await getDoc(docRef);

    if (docSnap.exists()) {
      return normalizeEventData(docSnap.id, docSnap.data());
    }

    // 2. Query by 'id' field
    const q1 = query(collection(firestore, 'events'), where('id', '==', cleanId));
    const querySnap1 = await getDocs(q1);
    if (!querySnap1.empty) {
      const firstDoc = querySnap1.docs[0];
      return normalizeEventData(firstDoc.id, firstDoc.data());
    }

    // 3. Query by 'eventId' field
    const q2 = query(collection(firestore, 'events'), where('eventId', '==', cleanId));
    const querySnap2 = await getDocs(q2);
    if (!querySnap2.empty) {
      const firstDoc = querySnap2.docs[0];
      return normalizeEventData(firstDoc.id, firstDoc.data());
    }

    return null;
  } catch (error) {
    console.warn('Firestore getEvent failed:', error);
    return null;
  }
};

/**
 * Subscribe to real-time updates for an event in Firestore (csbs-events-2).
 */
export const subscribeToEventInFirestore = async (
  eventId: string,
  onUpdate: (event: EventConfig | null) => void
): Promise<() => void> => {
  try {
    const firestore = await getFirestoreDb();
    const { doc, onSnapshot } = await import('firebase/firestore');

    const docRef = doc(firestore, 'events', eventId.trim());
    return onSnapshot(
      docRef,
      (snapshot) => {
        if (snapshot.exists()) {
          onUpdate(normalizeEventData(snapshot.id, snapshot.data()));
        } else {
          // Fallback to fetch if doc ID differs from field ID
          getEventFromFirestore(eventId).then(onUpdate);
        }
      },
      () => {
        getEventFromFirestore(eventId).then(onUpdate);
      }
    );
  } catch {
    getEventFromFirestore(eventId).then(onUpdate);
    return () => { };
  }
};

/**
 * SharkZ Event Configuration
 */
export const SHARKZ_EVENT: EventConfig = {
  id: 'sharkz-2026',
  eventId: 'sharkz-2026',
  eventName: 'SharkZ',
  tagline: 'Where Gen Z Ideas Make Waves',
  eventDescription:
    'SharkZ is an elite startup pitch event organized by the Department of Computer Science & Business Systems (CSBS), Vishnu Institute of Technology.',
  date: '26 September 2026',
  time: '09:00 AM IST',
  venue: 'VIT Bhimavaram',
  bannerUrl: '',
  totalSlots: 15,
  minTeamSize: 3,
  maxTeamSize: 4,
  teamSize: 4,
  registrationOpen: true,
  status: 'open',
  registrationDeadline: '',
  rules: [
    'Each team must consist of 3 to 4 members.',
    'Only 2nd & 3rd Year CSBS students are eligible.',
    'Ideas must be original and innovative pitch presentations.',
  ],
  formFields: DEFAULT_FORM_FIELDS,
  spreadsheetId: '1-SiRyWfFxQATg6mqPzzjuhlFlln9oyAxTCe5ITc52p8',
  createdAt: '2026-09-01T00:00:00.000Z',
  isActive: true,
};

/**
 * Legacy Strat-A-Thon 1.0 Event reference for historical registrations viewing
 */
export const LEGACY_STRATATHON_EVENT: EventConfig = {
  id: 'strat-a-thon-1.0',
  eventId: 'strat-a-thon-1.0',
  eventName: 'STRAT-A-THON 1.0',
  tagline: 'Legacy Event Registrations',
  eventDescription: 'Historical registrations for STRAT-A-THON 1.0',
  date: 'March 4–5, 2026',
  time: '09:00 AM IST',
  venue: 'C Block, VIT Campus',
  bannerUrl: '',
  totalSlots: 500,
  minTeamSize: 1,
  maxTeamSize: 5,
  teamSize: 5,
  registrationOpen: false,
  status: 'closed',
  registrationDeadline: '',
  rules: [],
  formFields: DEFAULT_FORM_FIELDS,
  createdAt: '2026-03-01T00:00:00.000Z',
  isActive: false,
};

/**
 * Fetch registrations from Firestore (csbs-events-2) 'registrations' collection.
 */
export const getRegistrationsFromFirestore = async (
  eventId?: string
): Promise<RegistrationSubmission[]> => {
  try {
    const firestore = await getFirestoreDb();
    const { collection, getDocs, query, where } = await import('firebase/firestore');

    const colRef = collection(firestore, 'registrations');
    let q = query(colRef);
    if (eventId && eventId.trim()) {
      q = query(colRef, where('eventId', '==', eventId.trim()));
    }

    const querySnap = await getDocs(q);
    const registrations: RegistrationSubmission[] = [];

    if (!querySnap.empty) {
      querySnap.docs.forEach((docSnap) => {
        const data = docSnap.data();
        registrations.push({
          id: docSnap.id,
          registrationId: data.registrationId || docSnap.id,
          ticketNumber: data.ticketNumber || '',
          eventId: data.eventId || '',
          eventName: data.eventName || '',
          submittedAt: data.submittedAt || '',
          formData: data.formData || {},
          teamMembers: data.teamMembers || [],
          pitchDetails: data.pitchDetails,
          verified: Boolean(data.verified),
        });
      });
    }

    return registrations;
  } catch (error) {
    console.warn('Firestore getRegistrations failed:', error);
    return [];
  }
};

const removeUndefined = (obj: any): any => {
  if (obj === null || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(removeUndefined);
  const cleaned: Record<string, any> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) {
      cleaned[key] = removeUndefined(value);
    }
  }
  return cleaned;
};

/**
 * Submit registration data to Firestore (csbs-events-2) 'registrations' collection.
 */
export const submitRegistrationToFirestore = async (
  eventId: string,
  eventName: string,
  formData: Record<string, any>,
  teamMembers: Array<Record<string, any>> = [],
  pitchDetails?: Record<string, any>
): Promise<{ success: boolean; registrationId: string; ticketNumber: string; message: string }> => {
  try {
    const firestore = await getFirestoreDb();
    const { doc, setDoc, serverTimestamp } = await import('firebase/firestore');

    const cleanEventId = eventId.trim();
    const isSharkZ = cleanEventId === 'sharkz-2026' || (eventName && eventName.toLowerCase().includes('sharkz'));
    const timestamp = Date.now();
    const registrationId = `CSBS-REG-${timestamp}`;

    let ticketNumber = '';
    if (isSharkZ) {
      const existing = await getRegistrationsFromFirestore('sharkz-2026');
      const sequentialNum = existing.length + 1;
      const paddedNum = String(sequentialNum).padStart(3, '0');
      ticketNumber = `SHARKZ-${paddedNum}`;
    } else {
      const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      let suffix = '';
      for (let i = 0; i < 4; i++) {
        suffix += chars.charAt(Math.floor(Math.random() * chars.length));
      }
      ticketNumber = `TKT-${timestamp}-${suffix}`;
    }

    const cleanRecord: Record<string, any> = {
      registrationId,
      ticketNumber,
      eventId: cleanEventId,
      eventName: eventName || 'SharkZ',
      submittedAt: new Date().toISOString(),
      formData: removeUndefined(formData),
      teamMembers: teamMembers.map(removeUndefined),
      verified: false,
      createdAt: serverTimestamp(),
    };

    if (pitchDetails) {
      cleanRecord.pitchDetails = removeUndefined(pitchDetails);
    } else if (formData.problemStatement) {
      cleanRecord.pitchDetails = removeUndefined({
        problemStatement: formData.problemStatement,
        proposedSolution: formData.proposedSolution,
        targetUsers: formData.targetUsers,
        businessModel: formData.businessModel,
        revenueModel: formData.revenueModel,
        marketPotential: formData.marketPotential,
        scalability: formData.scalability,
        prototypeConfirmed: Boolean(formData.prototypeConfirmed),
      });
    }

    // Save to Firestore 'registrations' collection
    await setDoc(doc(firestore, 'registrations', registrationId), cleanRecord);

    return {
      success: true,
      registrationId,
      ticketNumber,
      message: 'Registration submitted successfully!',
    };
  } catch (error) {
    console.error('Firestore submission error:', error);
    throw error;
  }
};

/**
 * Fetch all events from Firestore (csbs-events-2).
 * Includes SharkZ event as default active event.
 */
export const getAllEventsFromFirestore = async (): Promise<EventConfig[]> => {
  try {
    const firestore = await getFirestoreDb();
    const { collection, getDocs } = await import('firebase/firestore');

    const colRef = collection(firestore, 'events');
    const querySnap = await getDocs(colRef);

    const events: EventConfig[] = [];
    if (!querySnap.empty) {
      querySnap.docs.forEach((docSnap) => {
        events.push(normalizeEventData(docSnap.id, docSnap.data()));
      });
    }

    // Ensure SHARKZ_EVENT is present
    if (!events.some((e) => e.eventId === 'sharkz-2026' || e.id === 'sharkz-2026')) {
      events.unshift(SHARKZ_EVENT);
    }

    // Ensure LEGACY_STRATATHON_EVENT is present
    if (!events.some((e) => e.eventId === 'strat-a-thon-1.0' || e.id === 'strat-a-thon-1.0')) {
      events.push(LEGACY_STRATATHON_EVENT);
    }

    return events;
  } catch (error) {
    console.warn('Firestore getAllEvents failed:', error);
    return [SHARKZ_EVENT, LEGACY_STRATATHON_EVENT];
  }
};


