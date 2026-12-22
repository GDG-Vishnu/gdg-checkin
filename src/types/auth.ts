export type UserRole = 'super_admin' | 'gdg_member';

export interface AuthorizedMember {
  id: string;
  uid?: string;
  email: string;
  displayName: string;
  role: UserRole;
  active: boolean;
  addedAt?: string;
  addedBy?: string;
}

export interface AuthUser {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string | null;
  role: UserRole;
}

export interface AuthState {
  user: AuthUser | null;
  isAuthenticated: boolean;
  isAuthorized: boolean;
  isLoading: boolean;
  error: string | null;
}
