import type { User } from 'firebase/auth';
import { DEFAULT_ADMIN_ALLOWLIST, UNAUTHORIZED_MESSAGE } from '../config/eventConfig';
import type { AuthUser, AuthorizedMember, UserRole } from '../types/auth';
import { getFirebaseAuth, getFirestoreDb } from './firebase';
import { getFirebaseCollections, isFirebaseConfigValid } from './firebaseConfig';

const normalizeRole = (rawRole: unknown): UserRole => {
  return rawRole === 'super_admin' ? 'super_admin' : 'gdg_member';
};

const inFlightVerifications = new Map<string, Promise<AuthUser>>();
const CACHED_PROFILE_KEY = 'gdg_vitb_auth_profile';

const saveCachedProfile = (user: AuthUser): void => {
  try {
    localStorage.setItem(CACHED_PROFILE_KEY, JSON.stringify(user));
  } catch {
    // Ignore storage quota errors
  }
};

export const getCachedProfile = (): AuthUser | null => {
  try {
    const raw = localStorage.getItem(CACHED_PROFILE_KEY);
    return raw ? (JSON.parse(raw) as AuthUser) : null;
  } catch {
    return null;
  }
};

export const clearCachedProfile = (): void => {
  try {
    localStorage.removeItem(CACHED_PROFILE_KEY);
  } catch {
    // Ignore
  }
};

/**
 * Ensures `admins/admin1`..`admins/admin5` exist in Firestore `admins` collection.
 */
export const seedDefaultAdminsCollection = async (seededBy = 'system'): Promise<void> => {
  if (!isFirebaseConfigValid()) return;
  const db = await getFirestoreDb();
  const { members } = getFirebaseCollections();
  const { doc, getDoc, setDoc } = await import('firebase/firestore');

  for (const entry of DEFAULT_ADMIN_ALLOWLIST) {
    const ref = doc(db, members, entry.docId);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        id: entry.docId,
        email: entry.email,
        displayName: entry.displayName,
        role: entry.role,
        active: true,
        addedBy: seededBy,
        addedAt: new Date().toISOString(),
      });
    }
  }
};

/**
 * Verifies whether the signed-in Firebase user is in the Firestore `admins` collection
 * (`admin1`..`admin5` or added admins). Strictly denies everyone else.
 */
export const verifyAuthorizedMember = (firebaseUser: User): Promise<AuthUser> => {
  const existing = inFlightVerifications.get(firebaseUser.uid);
  if (existing) return existing;

  const task = (async (): Promise<AuthUser> => {
    const email = (firebaseUser.email ?? '').trim().toLowerCase();
    if (!email) {
      throw new Error(UNAUTHORIZED_MESSAGE);
    }

    const db = await getFirestoreDb();
    const { members } = getFirebaseCollections();
    const { collection, doc, getDoc, getDocs, limit, query, where } = await import(
      'firebase/firestore'
    );

    // 1. Query `admins` collection by normalized email (matches admin1..admin5)
    let authUser: AuthUser | null = null;
    try {
      const q = query(collection(db, members), where('email', '==', email), limit(1));
      const querySnap = await getDocs(q);
      if (!querySnap.empty) {
        const data = querySnap.docs[0].data();
        if (data.active === false) {
          throw new Error(UNAUTHORIZED_MESSAGE);
        }
        authUser = {
          uid: firebaseUser.uid,
          email,
          displayName:
            (data.displayName as string) || firebaseUser.displayName || email.split('@')[0],
          photoURL: firebaseUser.photoURL ?? null,
          role: normalizeRole(data.role),
        };
      }

      // 2. Fallback: document keyed by UID or email
      if (!authUser) {
        const byUidSnap = await getDoc(doc(db, members, firebaseUser.uid));
        if (byUidSnap.exists()) {
          const data = byUidSnap.data();
          if (data.active === false) throw new Error(UNAUTHORIZED_MESSAGE);
          authUser = {
            uid: firebaseUser.uid,
            email,
            displayName:
              (data.displayName as string) || firebaseUser.displayName || email.split('@')[0],
            photoURL: firebaseUser.photoURL ?? null,
            role: normalizeRole(data.role),
          };
        }
      }

      if (!authUser) {
        const byEmailDocSnap = await getDoc(doc(db, members, email));
        if (byEmailDocSnap.exists()) {
          const data = byEmailDocSnap.data();
          if (data.active === false) throw new Error(UNAUTHORIZED_MESSAGE);
          authUser = {
            uid: firebaseUser.uid,
            email,
            displayName:
              (data.displayName as string) || firebaseUser.displayName || email.split('@')[0],
            photoURL: firebaseUser.photoURL ?? null,
            role: normalizeRole(data.role),
          };
        }
      }
    } catch (err) {
      if (err instanceof Error && err.message === UNAUTHORIZED_MESSAGE) {
        clearCachedProfile();
        throw err;
      }
      // If offline during a persisted Firebase Auth session, allow cached profile for the same UID
      const cached = getCachedProfile();
      if (cached && cached.uid === firebaseUser.uid && cached.email === email) {
        return cached;
      }
    }

    if (authUser) {
      saveCachedProfile(authUser);
      return authUser;
    }

    // 3. First-time setup: if the user is one of the 5 configured admins, seed admin1..admin5
    const defaultAdmin = DEFAULT_ADMIN_ALLOWLIST.find((a) => a.email === email);
    if (defaultAdmin) {
      await seedDefaultAdminsCollection(email).catch(() => {});
      const seededUser: AuthUser = {
        uid: firebaseUser.uid,
        email,
        displayName: firebaseUser.displayName || defaultAdmin.displayName,
        photoURL: firebaseUser.photoURL ?? null,
        role: defaultAdmin.role,
      };
      saveCachedProfile(seededUser);
      return seededUser;
    }

    clearCachedProfile();
    throw new Error(UNAUTHORIZED_MESSAGE);
  })().finally(() => {
    inFlightVerifications.delete(firebaseUser.uid);
  });

  inFlightVerifications.set(firebaseUser.uid, task);
  return task;
};

export const signInWithGoogle = async (): Promise<AuthUser> => {
  if (!isFirebaseConfigValid()) {
    throw new Error(
      'Firebase Authentication is not configured yet. Please add your Firebase web configuration to .env.',
    );
  }

  const { GoogleAuthProvider, signInWithPopup, signInWithRedirect, signOut } = await import(
    'firebase/auth'
  );
  const auth = await getFirebaseAuth();
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });

  let credential;
  try {
    credential = await signInWithPopup(auth, provider);
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code ?? '';
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      throw new Error('Sign-in was cancelled. Please try again.');
    }
    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/operation-not-supported-in-this-environment'
    ) {
      // Mobile browsers often block popups — fall back to redirect sign-in
      await signInWithRedirect(auth, provider);
      throw new Error('Redirecting to Google Sign-In...');
    }
    if (code === 'auth/network-request-failed') {
      throw new Error('Network error while connecting to Google Sign-In. Check your connection.');
    }
    if (code === 'auth/unauthorized-domain') {
      throw new Error(
        `This domain (${window.location.hostname}) is not authorized in Firebase Authentication. Add it under Firebase Console → Authentication → Settings → Authorized domains.`,
      );
    }
    throw err;
  }

  try {
    return await verifyAuthorizedMember(credential.user);
  } catch (authError) {
    clearCachedProfile();
    await signOut(auth).catch(() => {});
    throw authError;
  }
};

export const signOutUser = async (): Promise<void> => {
  clearCachedProfile();
  if (!isFirebaseConfigValid()) return;
  const { signOut } = await import('firebase/auth');
  const auth = await getFirebaseAuth();
  await signOut(auth);
};

export const subscribeToAuthChanges = async (
  onAuthorized: (user: AuthUser | null) => void,
  onUnauthorized: (message: string) => void,
): Promise<() => void> => {
  if (!isFirebaseConfigValid()) {
    onAuthorized(null);
    return () => {};
  }

  const { getRedirectResult, onAuthStateChanged, signOut } = await import('firebase/auth');
  const auth = await getFirebaseAuth();

  // Complete mobile redirect sign-in if returning from Google
  getRedirectResult(auth).catch(() => {});

  return onAuthStateChanged(auth, async (firebaseUser) => {
    if (!firebaseUser) {
      clearCachedProfile();
      onAuthorized(null);
      return;
    }

    try {
      const authorizedUser = await verifyAuthorizedMember(firebaseUser);
      onAuthorized(authorizedUser);
    } catch (err) {
      clearCachedProfile();
      await signOut(auth).catch(() => {});
      onAuthorized(null);
      onUnauthorized(err instanceof Error ? err.message : UNAUTHORIZED_MESSAGE);
    }
  });
};

export const listAuthorizedMembers = async (): Promise<AuthorizedMember[]> => {
  if (!isFirebaseConfigValid()) return [];
  const db = await getFirestoreDb();
  const { members } = getFirebaseCollections();
  const { collection, getDocs } = await import('firebase/firestore');

  const snap = await getDocs(collection(db, members));
  return snap.docs
    .map((docSnap) => {
      const data = docSnap.data();
      return {
        id: docSnap.id,
        uid: (data.uid as string) || undefined,
        email: ((data.email as string) || docSnap.id).toLowerCase(),
        displayName: (data.displayName as string) || '',
        role: normalizeRole(data.role),
        active: data.active !== false,
        addedAt: (data.addedAt as string) || undefined,
        addedBy: (data.addedBy as string) || undefined,
      };
    })
    .sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }));
};

export const upsertAuthorizedMember = async (
  member: Omit<AuthorizedMember, 'id' | 'addedAt'>,
  addedByEmail: string,
): Promise<void> => {
  const cleanEmail = member.email.trim().toLowerCase();
  if (!cleanEmail) throw new Error('A valid email address is required.');

  const db = await getFirestoreDb();
  const { members } = getFirebaseCollections();
  const { collection, doc, getDocs, setDoc } = await import('firebase/firestore');

  // Reuse matching email docId if present, else assign next adminN slot
  const existingSnap = await getDocs(collection(db, members));
  const matched = existingSnap.docs.find(
    (d) => ((d.data().email as string) || '').toLowerCase() === cleanEmail,
  );

  let targetDocId = matched?.id;
  if (!targetDocId) {
    const maxNum = existingSnap.docs.reduce((max, d) => {
      const m = d.id.match(/^admin(\d+)$/i);
      return m ? Math.max(max, Number(m[1])) : max;
    }, DEFAULT_ADMIN_ALLOWLIST.length);
    targetDocId = `admin${maxNum + 1}`;
  }

  await setDoc(
    doc(db, members, targetDocId),
    {
      id: targetDocId,
      email: cleanEmail,
      uid: member.uid ?? null,
      displayName: member.displayName.trim() || cleanEmail.split('@')[0],
      role: member.role,
      active: member.active,
      addedBy: addedByEmail,
      addedAt: new Date().toISOString(),
    },
    { merge: true },
  );
};

export const removeAuthorizedMember = async (memberId: string): Promise<void> => {
  const db = await getFirestoreDb();
  const { members } = getFirebaseCollections();
  const { deleteDoc, doc } = await import('firebase/firestore');
  await deleteDoc(doc(db, members, memberId));
};
