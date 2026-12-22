import type { AuthUser } from '../types/auth';
import type { CheckInActivityLog, CheckInMethod, CheckInResult } from '../types/attendance';
import type { ParticipantRecord } from '../types/participant';
import { getFirestoreDb, getRealtimeDb } from './firebase';
import { getFirebaseCollections, isFirebaseConfigValid } from './firebaseConfig';

const getDbFlavor = (): 'firestore' | 'realtime_db' => {
  return import.meta.env.VITE_FIREBASE_DB_TYPE === 'realtime_db' ? 'realtime_db' : 'firestore';
};

const pickString = (source: Record<string, unknown>, keys: string[]): string => {
  for (const key of keys) {
    const val = source[key];
    if (typeof val === 'string' && val.trim()) return val.trim();
    if (typeof val === 'number') return String(val);
  }
  return '';
};

const formatTimestampValue = (val: unknown): string | null => {
  if (!val) return null;
  if (typeof val === 'string') return val;
  if (typeof val === 'number') return new Date(val).toISOString();
  if (typeof val === 'object' && val !== null && 'toDate' in val) {
    const ts = val as { toDate: () => Date };
    return ts.toDate().toISOString();
  }
  return null;
};

const normalizeParticipant = (
  docId: string,
  raw: Record<string, unknown>,
  serialNumber: number,
  attendanceMap: Map<string, Record<string, unknown>>,
  fallbackEventId: string,
): ParticipantRecord => {
  const formData =
    raw.formData && typeof raw.formData === 'object'
      ? (raw.formData as Record<string, unknown>)
      : {};
  const merged = { ...formData, ...raw };

  const registrationId =
    pickString(merged, ['registrationId', 'regId', 'ticketNumber', 'id']) || docId;
  const ticketNumber =
    pickString(merged, ['ticketNumber', 'ticketId', 'registrationId']) || registrationId;
  const participantId = pickString(merged, ['participantId', 'uid', 'userId']) || docId;
  const attendanceDoc =
    attendanceMap.get(registrationId) || attendanceMap.get(participantId) || attendanceMap.get(docId);

  const isCheckedIn =
    attendanceDoc?.status === 'checked_in' ||
    merged.checkInStatus === 'checked_in' ||
    merged.checkedIn === true;

  const qrCodeUrl = pickString(merged, ['qrCodeUrl', 'qrCode', 'qrUrl']);
  const ticketEmailSent =
    merged.ticketEmailSent === true || merged.qrEmailSent === true || Boolean(qrCodeUrl);

  return {
    serialNumber,
    participantId,
    registrationId,
    ticketNumber,
    qrToken: pickString(merged, ['qrToken', 'qrCode', 'ticketNumber', 'registrationId']) || ticketNumber,
    qrCodeUrl: qrCodeUrl || undefined,
    ticketEmailSent,
    ticketSentAt: formatTimestampValue(merged.ticketSentAt),
    eventId: pickString(merged, ['eventId']) || fallbackEventId,
    name: pickString(merged, ['name', 'fullName', 'participantName', 'leaderName']) || 'Unnamed Participant',
    rollNumber: pickString(merged, ['rollNumber', 'rollNo', 'regNo', 'studentId']).toUpperCase(),
    email: pickString(merged, ['email', 'emailAddress', 'collegeEmail']).toLowerCase(),
    mobileNumber: pickString(merged, ['mobileNumber', 'phone', 'phoneNumber', 'mobile']),
    collegeName: pickString(merged, ['collegeName', 'college', 'institution']),
    department: pickString(merged, ['department', 'branch', 'dept']),
    academicYear: pickString(merged, ['academicYear', 'year', 'yearOfStudy']),
    registrationDate:
      formatTimestampValue(merged.registrationDate ?? merged.submittedAt ?? merged.createdAt) ?? '',
    checkInStatus: isCheckedIn ? 'checked_in' : 'pending',
    checkInTime: formatTimestampValue(attendanceDoc?.checkedInAt ?? merged.checkedInAt),
    checkedInByUid: (attendanceDoc?.checkedInByUid as string) || (merged.checkedInByUid as string) || null,
    checkedInByName:
      (attendanceDoc?.checkedInByName as string) || (merged.checkedInByName as string) || null,
    checkInMethod:
      (attendanceDoc?.method as CheckInMethod) || (merged.checkInMethod as CheckInMethod) || null,
    raw: merged,
  };
};

export const fetchFirebaseParticipants = async (eventId: string): Promise<ParticipantRecord[]> => {
  if (!isFirebaseConfigValid() || !eventId.trim()) return [];

  if (getDbFlavor() === 'realtime_db') {
    const rtdb = await getRealtimeDb();
    const { registrations, attendance } = getFirebaseCollections();
    const { get, ref } = await import('firebase/database');
    const [regSnap, attSnap] = await Promise.all([
      get(ref(rtdb, `${registrations}/${eventId}`)),
      get(ref(rtdb, `${attendance}/${eventId}`)),
    ]);

    const attMap = new Map<string, Record<string, unknown>>();
    if (attSnap.exists()) {
      const attObj = attSnap.val() as Record<string, Record<string, unknown>>;
      for (const [key, val] of Object.entries(attObj)) {
        attMap.set(key, val);
      }
    }

    if (!regSnap.exists()) return [];
    const regObj = regSnap.val() as Record<string, Record<string, unknown>>;
    return Object.entries(regObj).map(([key, val], index) =>
      normalizeParticipant(key, val, index + 1, attMap, eventId),
    );
  }

  const db = await getFirestoreDb();
  const { registrations, attendance } = getFirebaseCollections();
  const { collection, getDocs, query, where } = await import('firebase/firestore');

  const [regSnap, attSnap] = await Promise.all([
    getDocs(query(collection(db, registrations), where('eventId', '==', eventId.trim()))),
    getDocs(query(collection(db, attendance), where('eventId', '==', eventId.trim()))),
  ]);

  const attMap = new Map<string, Record<string, unknown>>();
  attSnap.docs.forEach((d) => {
    const data = d.data();
    const key = (data.registrationId as string) || (data.participantId as string) || d.id;
    attMap.set(key, data);
  });

  return regSnap.docs.map((docSnap, index) =>
    normalizeParticipant(docSnap.id, docSnap.data(), index + 1, attMap, eventId),
  );
};

export const subscribeFirebaseParticipants = async (
  eventId: string,
  onUpdate: (participants: ParticipantRecord[]) => void,
  onError?: (err: Error) => void,
): Promise<() => void> => {
  if (!isFirebaseConfigValid() || !eventId.trim()) {
    onUpdate([]);
    return () => {};
  }

  if (getDbFlavor() === 'realtime_db') {
    const rtdb = await getRealtimeDb();
    const { registrations, attendance } = getFirebaseCollections();
    const { onValue, ref } = await import('firebase/database');
    let latestRegs: Record<string, Record<string, unknown>> = {};
    let latestAtt = new Map<string, Record<string, unknown>>();

    const emit = () => {
      const list = Object.entries(latestRegs).map(([key, val], index) =>
        normalizeParticipant(key, val, index + 1, latestAtt, eventId),
      );
      onUpdate(list);
    };

    const unsubReg = onValue(
      ref(rtdb, `${registrations}/${eventId}`),
      (snap) => {
        latestRegs = snap.exists() ? (snap.val() as Record<string, Record<string, unknown>>) : {};
        emit();
      },
      (err) => onError?.(err),
    );
    const unsubAtt = onValue(
      ref(rtdb, `${attendance}/${eventId}`),
      (snap) => {
        latestAtt = new Map();
        if (snap.exists()) {
          for (const [k, v] of Object.entries(snap.val() as Record<string, Record<string, unknown>>)) {
            latestAtt.set(k, v);
          }
        }
        emit();
      },
      (err) => onError?.(err),
    );

    return () => {
      unsubReg();
      unsubAtt();
    };
  }

  const db = await getFirestoreDb();
  const { registrations, attendance } = getFirebaseCollections();
  const { collection, onSnapshot, query, where } = await import('firebase/firestore');

  let regDocs: Array<{ id: string; data: Record<string, unknown> }> = [];
  let attMap = new Map<string, Record<string, unknown>>();

  const emit = () => {
    const list = regDocs.map((item, idx) =>
      normalizeParticipant(item.id, item.data, idx + 1, attMap, eventId),
    );
    onUpdate(list);
  };

  const unsubReg = onSnapshot(
    query(collection(db, registrations), where('eventId', '==', eventId.trim())),
    (snap) => {
      regDocs = snap.docs.map((d) => ({ id: d.id, data: d.data() }));
      emit();
    },
    (err) => onError?.(err),
  );

  const unsubAtt = onSnapshot(
    query(collection(db, attendance), where('eventId', '==', eventId.trim())),
    (snap) => {
      attMap = new Map();
      snap.docs.forEach((d) => {
        const data = d.data();
        const key = (data.registrationId as string) || (data.participantId as string) || d.id;
        attMap.set(key, data);
      });
      emit();
    },
    (err) => onError?.(err),
  );

  return () => {
    unsubReg();
    unsubAtt();
  };
};

export const checkInParticipantFirebase = async (
  participant: ParticipantRecord,
  actor: AuthUser,
  method: CheckInMethod,
): Promise<CheckInResult> => {
  if (!isFirebaseConfigValid()) {
    return { outcome: 'error', message: 'Firebase is not configured.' };
  }

  const attendanceDocId = `${participant.eventId}__${participant.registrationId}`;

  if (getDbFlavor() === 'realtime_db') {
    const rtdb = await getRealtimeDb();
    const { attendance, logs } = getFirebaseCollections();
    const { push, ref, runTransaction, serverTimestamp, set } = await import('firebase/database');
    const attRef = ref(rtdb, `${attendance}/${participant.eventId}/${participant.registrationId}`);

    let existingRecord: Record<string, unknown> | null = null;
    const txResult = await runTransaction(attRef, (current) => {
      if (current && current.status === 'checked_in') {
        existingRecord = current as Record<string, unknown>;
        return; // abort
      }
      return {
        eventId: participant.eventId,
        participantId: participant.participantId,
        registrationId: participant.registrationId,
        participantName: participant.name,
        rollNumber: participant.rollNumber,
        status: 'checked_in',
        checkedInAt: serverTimestamp(),
        checkedInByUid: actor.uid,
        checkedInByName: actor.displayName,
        method,
      };
    });

    if (!txResult.committed && existingRecord) {
      const rec = existingRecord as Record<string, unknown>;
      return {
        outcome: 'already_checked_in',
        message: 'Already Checked In',
        participant: {
          participantId: participant.participantId,
          registrationId: participant.registrationId,
          name: participant.name,
          rollNumber: participant.rollNumber,
          checkInTime: formatTimestampValue(rec.checkedInAt),
          checkedInByName: (rec.checkedInByName as string) || 'Authorized Member',
        },
      };
    }

    const logRef = push(ref(rtdb, `${logs}/${participant.eventId}`));
    await set(logRef, {
      eventId: participant.eventId,
      participantId: participant.participantId,
      registrationId: participant.registrationId,
      participantName: participant.name,
      rollNumber: participant.rollNumber,
      action: 'check_in',
      method,
      performedByUid: actor.uid,
      performedByName: actor.displayName,
      performedAt: serverTimestamp(),
    });

    return {
      outcome: 'success',
      message: 'Check-in Successful',
      participant: {
        participantId: participant.participantId,
        registrationId: participant.registrationId,
        name: participant.name,
        rollNumber: participant.rollNumber,
        checkInTime: new Date().toISOString(),
        checkedInByName: actor.displayName,
      },
    };
  }

  const db = await getFirestoreDb();
  const { attendance, logs } = getFirebaseCollections();
  const { collection, doc, runTransaction, serverTimestamp } = await import('firebase/firestore');

  const attRef = doc(db, attendance, attendanceDocId);
  const logRef = doc(collection(db, logs));

  const txOutcome = await runTransaction(db, async (tx) => {
    const snap = await tx.get(attRef);
    if (snap.exists() && snap.data().status === 'checked_in') {
      const data = snap.data();
      return {
        alreadyCheckedIn: true as const,
        checkedInAt: formatTimestampValue(data.checkedInAt),
        checkedInByName: (data.checkedInByName as string) || 'Authorized Member',
      };
    }

    tx.set(attRef, {
      eventId: participant.eventId,
      participantId: participant.participantId,
      registrationId: participant.registrationId,
      participantName: participant.name,
      rollNumber: participant.rollNumber,
      status: 'checked_in',
      checkedInAt: serverTimestamp(),
      checkedInByUid: actor.uid,
      checkedInByName: actor.displayName,
      method,
    });

    tx.set(logRef, {
      eventId: participant.eventId,
      participantId: participant.participantId,
      registrationId: participant.registrationId,
      participantName: participant.name,
      rollNumber: participant.rollNumber,
      action: 'check_in',
      method,
      performedByUid: actor.uid,
      performedByName: actor.displayName,
      performedAt: serverTimestamp(),
    });

    return { alreadyCheckedIn: false as const };
  });

  if (txOutcome.alreadyCheckedIn) {
    return {
      outcome: 'already_checked_in',
      message: 'Already Checked In',
      participant: {
        participantId: participant.participantId,
        registrationId: participant.registrationId,
        name: participant.name,
        rollNumber: participant.rollNumber,
        checkInTime: txOutcome.checkedInAt,
        checkedInByName: txOutcome.checkedInByName,
      },
    };
  }

  return {
    outcome: 'success',
    message: 'Check-in Successful',
    participant: {
      participantId: participant.participantId,
      registrationId: participant.registrationId,
      name: participant.name,
      rollNumber: participant.rollNumber,
      checkInTime: new Date().toISOString(),
      checkedInByName: actor.displayName,
    },
  };
};

export const undoCheckInFirebase = async (
  participant: ParticipantRecord,
  actor: AuthUser,
): Promise<void> => {
  if (!isFirebaseConfigValid()) {
    throw new Error('Firebase is not configured.');
  }

  const db = await getFirestoreDb();
  const { attendance, logs } = getFirebaseCollections();
  const { collection, doc, runTransaction, serverTimestamp } = await import('firebase/firestore');

  const attRef = doc(db, attendance, `${participant.eventId}__${participant.registrationId}`);
  const logRef = doc(collection(db, logs));

  await runTransaction(db, async (tx) => {
    tx.set(
      attRef,
      {
        status: 'undone',
        undoneAt: serverTimestamp(),
        undoneByUid: actor.uid,
        undoneByName: actor.displayName,
      },
      { merge: true },
    );
    tx.set(logRef, {
      eventId: participant.eventId,
      participantId: participant.participantId,
      registrationId: participant.registrationId,
      participantName: participant.name,
      rollNumber: participant.rollNumber,
      action: 'undo_check_in',
      method: 'manual',
      performedByUid: actor.uid,
      performedByName: actor.displayName,
      performedAt: serverTimestamp(),
    });
  });
};

export const fetchCheckInLogsFirebase = async (eventId: string): Promise<CheckInActivityLog[]> => {
  if (!isFirebaseConfigValid() || !eventId.trim()) return [];
  const db = await getFirestoreDb();
  const { logs } = getFirebaseCollections();
  const { collection, getDocs, limit, orderBy, query, where } = await import('firebase/firestore');

  const q = query(
    collection(db, logs),
    where('eventId', '==', eventId.trim()),
    orderBy('performedAt', 'desc'),
    limit(100),
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => {
    const data = d.data();
    return {
      id: d.id,
      eventId: (data.eventId as string) || eventId,
      participantId: (data.participantId as string) || '',
      registrationId: (data.registrationId as string) || '',
      participantName: (data.participantName as string) || '',
      rollNumber: (data.rollNumber as string) || '',
      action: data.action === 'undo_check_in' ? 'undo_check_in' : 'check_in',
      method: data.method === 'qr' ? 'qr' : 'manual',
      performedByUid: (data.performedByUid as string) || '',
      performedByName: (data.performedByName as string) || '',
      performedAt: formatTimestampValue(data.performedAt) ?? '',
    };
  });
};
