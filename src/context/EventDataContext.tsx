import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { getBrowserTabTitle } from '../config/eventConfig';
import { calculateDashboardStats, fetchActivityLogs } from '../services/attendanceService';
import { fetchEventConfig, getDefaultEventConfig, saveEventConfig } from '../services/eventService';
import { isFirebaseConfigValid } from '../services/firebaseConfig';
import { isGoogleSheetsConfigured } from '../services/googleSheetsService';
import { fetchParticipants, subscribeToParticipants } from '../services/participantService';
import type { CheckInActivityLog, DashboardStats } from '../types/attendance';
import type { EventConfig } from '../types/event';
import type { ParticipantRecord } from '../types/participant';
import { useAuth } from './AuthContext';

export type ConnectionStatus = 'connected' | 'syncing' | 'offline' | 'unconfigured' | 'error';

interface EventDataContextValue {
  eventConfig: EventConfig;
  participants: ParticipantRecord[];
  activityLogs: CheckInActivityLog[];
  stats: DashboardStats;
  isLoading: boolean;
  isSyncing: boolean;
  lastSyncedAt: string | null;
  connectionStatus: ConnectionStatus;
  dataError: string | null;
  refreshData: () => Promise<void>;
  updateEventConfig: (nextConfig: EventConfig) => Promise<void>;
}

const EventDataContext = createContext<EventDataContextValue | undefined>(undefined);

export function EventDataProvider({ children }: { children: ReactNode }) {
  const { isAuthenticated, isSuperAdmin } = useAuth();
  const [eventConfig, setEventConfig] = useState<EventConfig>(() => getDefaultEventConfig());
  const [participants, setParticipants] = useState<ParticipantRecord[]>([]);
  const [activityLogs, setActivityLogs] = useState<CheckInActivityLog[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('unconfigured');
  const [dataError, setDataError] = useState<string | null>(null);

  // Keep browser tab title synchronized with centralized event configuration
  useEffect(() => {
    document.title = getBrowserTabTitle(eventConfig);
  }, [eventConfig]);

  const isSourceConfigured = useMemo(() => {
    if (eventConfig.registrationDataSource === 'google_sheets') {
      return isGoogleSheetsConfigured();
    }
    return isFirebaseConfigValid() && Boolean(eventConfig.eventId.trim());
  }, [eventConfig]);

  useEffect(() => {
    if (!isAuthenticated) {
      setParticipants([]);
      setActivityLogs([]);
      setLastSyncedAt(null);
      setDataError(null);
      return;
    }

    let mounted = true;
    let unsub: (() => void) | undefined;

    const init = async () => {
      setIsLoading(true);
      const loadedConfig = await fetchEventConfig();
      if (!mounted) return;
      setEventConfig(loadedConfig);

      const configured =
        loadedConfig.registrationDataSource === 'google_sheets'
          ? isGoogleSheetsConfigured()
          : isFirebaseConfigValid() && Boolean(loadedConfig.eventId.trim());

      if (!configured) {
        setConnectionStatus('unconfigured');
        setParticipants([]);
        setActivityLogs([]);
        setIsLoading(false);
        return;
      }

      setConnectionStatus('syncing');
      try {
        const unsubscribe = await subscribeToParticipants(
          loadedConfig,
          (list) => {
            if (!mounted) return;
            setParticipants(list);
            setLastSyncedAt(new Date().toISOString());
            setConnectionStatus(navigator.onLine ? 'connected' : 'offline');
            setDataError(null);
            setIsLoading(false);
          },
          (err) => {
            if (!mounted) return;
            setDataError(err.message);
            setConnectionStatus('error');
            setIsLoading(false);
          },
        );

        if (!mounted) {
          unsubscribe();
          return;
        }
        unsub = unsubscribe;

        if (isSuperAdmin) {
          const logs = await fetchActivityLogs(loadedConfig).catch(() => []);
          if (mounted) setActivityLogs(logs);
        } else {
          setActivityLogs([]);
        }
      } catch (err) {
        if (!mounted) return;
        setDataError(err instanceof Error ? err.message : 'Failed to connect to registration source.');
        setConnectionStatus('error');
        setIsLoading(false);
      }
    };

    init();

    const handleOnline = () =>
      setConnectionStatus((prev) => (prev === 'offline' ? 'connected' : prev));
    const handleOffline = () => setConnectionStatus('offline');
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      mounted = false;
      if (unsub) unsub();
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [isAuthenticated, isSuperAdmin]);

  const refreshData = useCallback(async () => {
    if (!isAuthenticated || !isSourceConfigured) return;
    setIsSyncing(true);
    setConnectionStatus('syncing');
    try {
      const [list, logs] = await Promise.all([
        fetchParticipants(eventConfig),
        isSuperAdmin ? fetchActivityLogs(eventConfig).catch(() => []) : Promise.resolve([]),
      ]);
      setParticipants(list);
      setActivityLogs(logs);
      setLastSyncedAt(new Date().toISOString());
      setConnectionStatus(navigator.onLine ? 'connected' : 'offline');
      setDataError(null);
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Synchronization failed.');
      setConnectionStatus('error');
    } finally {
      setIsSyncing(false);
    }
  }, [eventConfig, isAuthenticated, isSourceConfigured, isSuperAdmin]);

  const updateEventConfig = useCallback(async (nextConfig: EventConfig) => {
    const saved = await saveEventConfig(nextConfig);
    setEventConfig(saved);
  }, []);

  const stats = useMemo(() => calculateDashboardStats(participants), [participants]);

  return (
    <EventDataContext.Provider
      value={{
        eventConfig,
        participants,
        activityLogs,
        stats,
        isLoading,
        isSyncing,
        lastSyncedAt,
        connectionStatus,
        dataError,
        refreshData,
        updateEventConfig,
      }}
    >
      {children}
    </EventDataContext.Provider>
  );
}

export function useEventData(): EventDataContextValue {
  const ctx = useContext(EventDataContext);
  if (!ctx) {
    throw new Error('useEventData must be used within an EventDataProvider');
  }
  return ctx;
}
