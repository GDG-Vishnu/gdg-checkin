export interface FirebaseConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  databaseURL?: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  measurementId?: string;
}

const isPlaceholder = (value: string | undefined): boolean => {
  if (!value) return true;
  const trimmed = value.trim();
  return !trimmed || trimmed.startsWith('your_') || trimmed.includes('your_firebase_');
};

export const getFirebaseConfig = (): FirebaseConfig => {
  return {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY ?? '',
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN ?? '',
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID ?? '',
    databaseURL: import.meta.env.VITE_FIREBASE_DATABASE_URL || undefined,
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET ?? '',
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID ?? '',
    appId: import.meta.env.VITE_FIREBASE_APP_ID ?? '',
    measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || undefined,
  };
};

/**
 * Validate Firebase configuration
 */
export const isFirebaseConfigValid = (): boolean => {
  const config = getFirebaseConfig();
  return (
    !isPlaceholder(config.apiKey) &&
    !isPlaceholder(config.authDomain) &&
    !isPlaceholder(config.projectId) &&
    !isPlaceholder(config.appId)
  );
};

export interface FirebaseConfigStatus {
  isValid: boolean;
  projectId: string;
  missingKeys: string[];
}

export const getFirebaseConfigStatus = (): FirebaseConfigStatus => {
  const config = getFirebaseConfig();
  const checks: Array<[string, string | undefined]> = [
    ['VITE_FIREBASE_API_KEY', config.apiKey],
    ['VITE_FIREBASE_AUTH_DOMAIN', config.authDomain],
    ['VITE_FIREBASE_PROJECT_ID', config.projectId],
    ['VITE_FIREBASE_STORAGE_BUCKET', config.storageBucket],
    ['VITE_FIREBASE_MESSAGING_SENDER_ID', config.messagingSenderId],
    ['VITE_FIREBASE_APP_ID', config.appId],
  ];

  const missingKeys = checks
    .filter(([, val]) => isPlaceholder(val))
    .map(([key]) => key);

  return {
    isValid:
      !isPlaceholder(config.apiKey) &&
      !isPlaceholder(config.authDomain) &&
      !isPlaceholder(config.projectId) &&
      !isPlaceholder(config.appId),
    projectId: isPlaceholder(config.projectId) ? '' : config.projectId,
    missingKeys,
  };
};

export const getFirebaseCollections = () => ({
  events: (import.meta.env.VITE_FIREBASE_EVENTS_COLLECTION ?? 'events').trim() || 'events',
  registrations:
    (import.meta.env.VITE_FIREBASE_REGISTRATIONS_COLLECTION ?? 'registrations').trim() ||
    'registrations',
  attendance:
    (import.meta.env.VITE_FIREBASE_ATTENDANCE_COLLECTION ?? 'attendance').trim() || 'attendance',
  members:
    (import.meta.env.VITE_FIREBASE_MEMBERS_COLLECTION ?? 'admins').trim() ||
    'admins',
  logs:
    (import.meta.env.VITE_FIREBASE_LOGS_COLLECTION ?? 'checkin_logs').trim() || 'checkin_logs',
});
