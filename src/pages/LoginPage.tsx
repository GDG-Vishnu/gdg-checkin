import { Navigate } from 'react-router-dom';
import { GdgMark, GoogleGIcon, AlertCircleIcon } from '../components/ui/Icons';
import { APP_BRANDING } from '../config/eventConfig';
import { useAuth } from '../context/AuthContext';
import { getDefaultEventConfig } from '../services/eventService';
import { getFirebaseConfigStatus } from '../services/firebaseConfig';

export default function LoginPage() {
  const {
    isAuthenticated,
    isLoading,
    isSigningIn,
    isFirebaseConfigured,
    authError,
    loginWithGoogle,
    clearAuthError,
  } = useAuth();

  const eventConfig = getDefaultEventConfig();
  const firebaseStatus = getFirebaseConfigStatus();

  if (isLoading) {
    return (
      <div className="md3-fullscreen-loader" role="status" aria-label="Checking session">
        <div className="md3-spinner" />
        <p className="md3-loader-text">Checking authentication status...</p>
      </div>
    );
  }

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  const handleGoogleLogin = async () => {
    clearAuthError();
    await loginWithGoogle();
  };

  return (
    <div className="login-page">
      <main className="login-card" aria-labelledby="login-heading">
        {/* Subtle 4-color Google brand accent strip */}
        <div className="google-accent-bar" aria-hidden="true">
          <span className="bar-blue" />
          <span className="bar-red" />
          <span className="bar-yellow" />
          <span className="bar-green" />
        </div>

        <div className="login-card-body">
          <div className="login-logo-wrap">
            {eventConfig.eventLogo ? (
              <img
                src={eventConfig.eventLogo}
                alt={APP_BRANDING.organizationName}
                className="login-custom-logo"
              />
            ) : (
              <GdgMark size={52} />
            )}
          </div>

          <p className="login-org-name">{APP_BRANDING.organizationName}</p>
          <h1 id="login-heading" className="login-event-name">
            {eventConfig.eventName}
          </h1>
          <span className="login-portal-badge">Event Check-in Portal</span>

          <p className="login-supporting-text">
            Sign in with your authorized Google account to manage participant check-ins and
            attendance.
          </p>

          {!isFirebaseConfigured && (
            <div className="md3-alert md3-alert-info" role="status">
              <AlertCircleIcon size={18} />
              <div>
                <strong>Firebase web configuration incomplete</strong>
                <p>
                  Set these keys in <code>.env</code> from your Firebase Console Web App:{' '}
                  <code>{firebaseStatus.missingKeys.join(', ')}</code>.
                </p>
              </div>
            </div>
          )}

          {authError && (
            <div className="md3-alert md3-alert-error" role="alert">
              <AlertCircleIcon size={18} />
              <span>{authError}</span>
            </div>
          )}

          <button
            type="button"
            className="google-signin-btn"
            onClick={handleGoogleLogin}
            disabled={isSigningIn}
          >
            {isSigningIn ? (
              <>
                <span className="md3-btn-spinner" />
                <span>Signing in...</span>
              </>
            ) : (
              <>
                <GoogleGIcon size={20} />
                <span>Continue with Google</span>
              </>
            )}
          </button>

          <p className="login-restriction-note">
            Restricted to authorized GDG VITB members.
          </p>
        </div>
      </main>

      <footer className="login-footer">
        <p>{APP_BRANDING.copyrightText}</p>
        <p className="login-footer-sub">
          {APP_BRANDING.fullOrganizationName} · {APP_BRANDING.universityName}
        </p>
      </footer>
    </div>
  );
}
