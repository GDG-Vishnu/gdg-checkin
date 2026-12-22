import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  signInWithGoogle,
  signOutUser,
  subscribeToAuthChanges,
} from '../services/authService';
import { isFirebaseConfigValid } from '../services/firebaseConfig';
import type { AuthUser } from '../types/auth';

interface AuthContextValue {
  user: AuthUser | null;
  isAuthenticated: boolean;
  isSuperAdmin: boolean;
  isLoading: boolean;
  isSigningIn: boolean;
  isFirebaseConfigured: boolean;
  authError: string | null;
  clearAuthError: () => void;
  loginWithGoogle: () => Promise<boolean>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSigningIn, setIsSigningIn] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const firebaseConfigured = isFirebaseConfigValid();

  useEffect(() => {
    let unsub: (() => void) | undefined;
    let mounted = true;

    subscribeToAuthChanges(
      (authorizedUser) => {
        if (!mounted) return;
        setUser(authorizedUser);
        if (authorizedUser) {
          setAuthError(null);
        }
        setIsLoading(false);
      },
      (errorMsg) => {
        if (!mounted) return;
        setUser(null);
        setAuthError(errorMsg);
        setIsLoading(false);
      },
    )
      .then((unsubscribe) => {
        if (!mounted) {
          unsubscribe();
          return;
        }
        unsub = unsubscribe;
      })
      .catch((err) => {
        if (!mounted) return;
        setAuthError(err instanceof Error ? err.message : 'Authentication initialization failed.');
        setIsLoading(false);
      });

    return () => {
      mounted = false;
      if (unsub) unsub();
    };
  }, []);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const loginWithGoogle = useCallback(async (): Promise<boolean> => {
    setAuthError(null);
    setIsSigningIn(true);
    try {
      const authorizedUser = await signInWithGoogle();
      setUser(authorizedUser);
      return true;
    } catch (err) {
      setUser(null);
      setAuthError(err instanceof Error ? err.message : 'Failed to sign in with Google.');
      return false;
    } finally {
      setIsSigningIn(false);
    }
  }, []);

  const logout = useCallback(async () => {
    await signOutUser();
    setUser(null);
    setAuthError(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: user !== null,
        isSuperAdmin: user?.role === 'super_admin',
        isLoading,
        isSigningIn,
        isFirebaseConfigured: firebaseConfigured,
        authError,
        clearAuthError,
        loginWithGoogle,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
