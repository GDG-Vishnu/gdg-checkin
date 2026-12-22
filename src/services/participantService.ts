import type { EventConfig } from '../types/event';
import type { ParticipantFilter, ParticipantRecord } from '../types/participant';
import {
  fetchFirebaseParticipants,
  subscribeFirebaseParticipants,
} from './firebaseService';
import { fetchGoogleSheetsParticipants } from './googleSheetsService';

export const fetchParticipants = async (
  eventConfig: EventConfig,
): Promise<ParticipantRecord[]> => {
  if (eventConfig.registrationDataSource === 'google_sheets') {
    return fetchGoogleSheetsParticipants(eventConfig);
  }
  return fetchFirebaseParticipants(eventConfig.eventId);
};

export const subscribeToParticipants = async (
  eventConfig: EventConfig,
  onUpdate: (participants: ParticipantRecord[]) => void,
  onError?: (err: Error) => void,
): Promise<() => void> => {
  if (eventConfig.registrationDataSource === 'google_sheets') {
    let active = true;
    const pollMs = Math.max(10, Number(import.meta.env.VITE_SHEETS_AUTO_SYNC_SECONDS ?? 30)) * 1000;

    const load = async () => {
      try {
        const list = await fetchGoogleSheetsParticipants(eventConfig);
        if (active) onUpdate(list);
      } catch (err) {
        if (active && onError) {
          onError(err instanceof Error ? err : new Error('Failed to sync Google Sheets'));
        }
      }
    };

    await load();
    const timer = window.setInterval(load, pollMs);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }

  return subscribeFirebaseParticipants(eventConfig.eventId, onUpdate, onError);
};

export const filterAndSortParticipants = (
  participants: ParticipantRecord[],
  filter: ParticipantFilter,
): ParticipantRecord[] => {
  const query = filter.search.trim().toLowerCase();

  const filtered = participants.filter((p) => {
    if (filter.status !== 'all' && p.checkInStatus !== filter.status) {
      return false;
    }
    if (filter.department && p.department.toLowerCase() !== filter.department.toLowerCase()) {
      return false;
    }
    if (filter.academicYear && p.academicYear.toLowerCase() !== filter.academicYear.toLowerCase()) {
      return false;
    }
    if (!query) return true;

    return (
      p.name.toLowerCase().includes(query) ||
      p.rollNumber.toLowerCase().includes(query) ||
      p.registrationId.toLowerCase().includes(query) ||
      p.email.toLowerCase().includes(query)
    );
  });

  const dir = filter.sortDir === 'desc' ? -1 : 1;

  return [...filtered].sort((a, b) => {
    switch (filter.sortBy) {
      case 'name':
        return a.name.localeCompare(b.name) * dir;
      case 'rollNumber':
        return a.rollNumber.localeCompare(b.rollNumber) * dir;
      case 'registrationDate':
        return (a.registrationDate || '').localeCompare(b.registrationDate || '') * dir;
      case 'checkInTime':
        return (a.checkInTime || '').localeCompare(b.checkInTime || '') * dir;
      case 'serialNumber':
      default:
        return (a.serialNumber - b.serialNumber) * dir;
    }
  });
};
