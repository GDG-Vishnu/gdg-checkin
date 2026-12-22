import type { Analytics } from 'firebase/analytics';
import type { FirebaseApp } from 'firebase/app';
import type { Auth } from 'firebase/auth';
import type { Database } from 'firebase/database';
import type { Firestore } from 'firebase/firestore';
import { getFirebaseConfig, isFirebaseConfigValid } from './firebaseConfig';

let appPromise: Promise<FirebaseApp> | null = null;
let authPromise: Promise<Auth> | null = null;
let firestorePromise: Promise<Firestore> | null = null;
let rtdbPromise: Promise<Database> | null = null;
let analyticsPromise: Promise<Analytics> | null = null;

export const getFirebaseApp = (): Promise<FirebaseApp> => {
  if (!isFirebaseConfigValid()) {
    return Promise.reject(
      new Error(
        'Firebase web configuration is not set. Add your VITE_FIREBASE_* values in .env.local or .env.',
      ),
    );
  }
  if (!appPromise) {
    appPromise = (async () => {
      const { initializeApp, getApps, getApp } = await import('firebase/app');
      const config = getFirebaseConfig();
      return getApps().length > 0 ? getApp() : initializeApp(config);
    })().catch((err) => {
      appPromise = null;
      throw err;
    });
  }
  return appPromise;
};

export const getFirebaseAuth = (): Promise<Auth> => {
  if (!authPromise) {
    authPromise = (async () => {
      const [{ browserLocalPersistence, getAuth, setPersistence }, app] = await Promise.all([
        import('firebase/auth'),
        getFirebaseApp(),
      ]);
      const auth = getAuth(app);
      await setPersistence(auth, browserLocalPersistence).catch(() => {});
      return auth;
    })().catch((err) => {
      authPromise = null;
      throw err;
    });
  }
  return authPromise;
};

export const getFirestoreDb = (): Promise<Firestore> => {
  if (!firestorePromise) {
    firestorePromise = (async () => {
      const [{ getFirestore }, app] = await Promise.all([
        import('firebase/firestore'),
        getFirebaseApp(),
      ]);
      return getFirestore(app);
    })().catch((err) => {
      firestorePromise = null;
      throw err;
    });
  }
  return firestorePromise;
};

export const getRealtimeDb = (): Promise<Database> => {
  if (!rtdbPromise) {
    rtdbPromise = (async () => {
      const [{ getDatabase }, app] = await Promise.all([
        import('firebase/database'),
        getFirebaseApp(),
      ]);
      return getDatabase(app);
    })().catch((err) => {
      rtdbPromise = null;
      throw err;
    });
  }
  return rtdbPromise;
};

export const getFirebaseAnalytics = (): Promise<Analytics> => {
  if (!analyticsPromise) {
    analyticsPromise = (async () => {
      const [{ getAnalytics }, app] = await Promise.all([
        import('firebase/analytics'),
        getFirebaseApp(),
      ]);
      return getAnalytics(app);
    })().catch((err) => {
      analyticsPromise = null;
      throw err;
    });
  }
  return analyticsPromise;
};
