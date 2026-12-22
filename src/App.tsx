import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import ProtectedRoute from './components/ProtectedRoute';
import AppShell from './components/layout/AppShell';
import ErrorBoundary from './components/ui/ErrorBoundary';
import { AuthProvider } from './context/AuthContext';
import { EventDataProvider } from './context/EventDataContext';
import { ToastProvider } from './context/ToastContext';

const LoginPage = lazy(() => import('./pages/LoginPage'));
const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const ParticipantsPage = lazy(() => import('./pages/ParticipantsPage'));
const CheckInPage = lazy(() => import('./pages/CheckInPage'));
const AttendancePage = lazy(() => import('./pages/AttendancePage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));

const RouteLoader = () => (
  <div className="md3-fullscreen-loader" role="status" aria-label="Loading page">
    <div className="md3-spinner" />
  </div>
);

function ProtectedShell({ children }: { children: React.ReactNode }) {
  return (
    <ProtectedRoute>
      <AppShell>{children}</AppShell>
    </ProtectedRoute>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <ToastProvider>
          <AuthProvider>
            <EventDataProvider>
              <Suspense fallback={<RouteLoader />}>
                <Routes>
                  {/* Authentication entry points */}
                  <Route path="/" element={<LoginPage />} />
                  <Route path="/login" element={<LoginPage />} />

                  {/* Backward compatibility for legacy /admin routes */}
                  <Route path="/admin" element={<Navigate to="/dashboard" replace />} />
                  <Route path="/admin/*" element={<Navigate to="/dashboard" replace />} />

                  {/* Protected GDG VITB Check-in Platform Routes */}
                  <Route
                    path="/dashboard"
                    element={
                      <ProtectedShell>
                        <DashboardPage />
                      </ProtectedShell>
                    }
                  />
                  <Route
                    path="/participants"
                    element={
                      <ProtectedShell>
                        <ParticipantsPage />
                      </ProtectedShell>
                    }
                  />
                  <Route
                    path="/check-in"
                    element={
                      <ProtectedShell>
                        <CheckInPage />
                      </ProtectedShell>
                    }
                  />
                  <Route
                    path="/attendance"
                    element={
                      <ProtectedShell>
                        <AttendancePage />
                      </ProtectedShell>
                    }
                  />
                  <Route
                    path="/settings"
                    element={
                      <ProtectedShell>
                        <SettingsPage />
                      </ProtectedShell>
                    }
                  />

                  {/* Fallback */}
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
              </Suspense>
            </EventDataProvider>
          </AuthProvider>
        </ToastProvider>
      </BrowserRouter>
    </ErrorBoundary>
  );
}

export default App;
