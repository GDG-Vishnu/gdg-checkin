import type { UserRole } from '../types/auth';
import type { AppBranding, EventConfig, RegistrationSource } from '../types/event';

export const APP_BRANDING: AppBranding = {
  organizationName: 'GDG VITB',
  fullOrganizationName: 'Google Developer Groups On Campus',
  universityName: 'Vishnu Institute of Technology, Bhimavaram',
  applicationName: 'GDG VITB Check-in',
  applicationDescription: 'Event Check-in and Attendance Management Platform',
  copyrightText: '© 2026 GDG VITB',
};

export const UNAUTHORIZED_MESSAGE =
  'Access Denied. This platform is restricted to authorized GDG VITB members. Please contact the event administrator.';

export interface DefaultAdminEntry {
  docId: string;
  email: string;
  displayName: string;
  role: UserRole;
}

/**
 * Authorized GDG VITB admins stored in Firestore `admins` collection (admin1..admin5).
 */
export const DEFAULT_ADMIN_ALLOWLIST: DefaultAdminEntry[] = [
  {
    docId: 'admin1',
    email: '24pa1a5723@vishnu.edu.in',
    displayName: 'GDG VITB Admin 1',
    role: 'super_admin',
  },
  {
    docId: 'admin2',
    email: '25pa1a05j5@vishnu.edu.in',
    displayName: 'GDG VITB Admin 2',
    role: 'gdg_member',
  },
  {
    docId: 'admin3',
    email: '24pa1a12d7@vishnu.edu.in',
    displayName: 'GDG VITB Admin 3',
    role: 'gdg_member',
  },
  {
    docId: 'admin4',
    email: '24pa1a1295@vishnu.edu.in',
    displayName: 'GDG VITB Admin 4',
    role: 'gdg_member',
  },
  {
    docId: 'admin5',
    email: '25pa1a12d6@vishnu.edu.in',
    displayName: 'GDG VITB Admin 5',
    role: 'gdg_member',
  },
];

export const extractSpreadsheetId = (urlOrId: string | undefined): string => {
  const trimmed = (urlOrId ?? '').trim();
  if (!trimmed) return '';
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/i);
  if (match && match[1]) return match[1];
  return trimmed;
};

export const extractSpreadsheetGid = (url: string | undefined): string => {
  const trimmed = (url ?? '').trim();
  if (!trimmed) return '';
  const match = trimmed.match(/[?#&]gid=(\d+)/i);
  return match && match[1] ? match[1] : '';
};

const parseRegistrationSource = (value: string | undefined): RegistrationSource => {
  return value?.trim().toLowerCase() === 'google_sheets' ? 'google_sheets' : 'firebase';
};

const parseCapacity = (value: string | undefined): number | null => {
  if (!value || !value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
};

const rawSheetUrl = (import.meta.env.VITE_GOOGLE_SHEET_URL ?? '').trim();
const rawSheetId = (import.meta.env.VITE_GOOGLE_SHEET_ID ?? '').trim();

/**
 * Centralized event configuration.
 * Future events can be managed here or via environment / backend configuration
 * without rewriting application components.
 */
export const DEFAULT_EVENT_CONFIG: EventConfig = {
  eventId: (import.meta.env.VITE_EVENT_ID ?? '').trim(),
  eventName:
    (import.meta.env.VITE_EVENT_NAME ?? 'Cloud Computing Workshop').trim() ||
    'Cloud Computing Workshop',
  eventDate: (import.meta.env.VITE_EVENT_DATE ?? '').trim(),
  eventTime: (import.meta.env.VITE_EVENT_TIME ?? '').trim(),
  venue: (import.meta.env.VITE_EVENT_VENUE ?? '').trim(),
  eventDescription: (import.meta.env.VITE_EVENT_DESCRIPTION ?? '').trim(),
  eventLogo: (import.meta.env.VITE_EVENT_LOGO_URL ?? '').trim(),
  organizerName: (import.meta.env.VITE_EVENT_ORGANIZER ?? 'GDG VITB').trim() || 'GDG VITB',
  registrationDataSource: parseRegistrationSource(import.meta.env.VITE_REGISTRATION_SOURCE),
  registrationCapacity: parseCapacity(import.meta.env.VITE_EVENT_CAPACITY),
  spreadsheetUrl: rawSheetUrl,
  spreadsheetId: extractSpreadsheetId(rawSheetUrl) || extractSpreadsheetId(rawSheetId),
  sheetName: (import.meta.env.VITE_GOOGLE_SHEET_NAME ?? 'Form Responses 1').trim() || 'Form Responses 1',
};

export const getBrowserTabTitle = (eventConfig: EventConfig): string => {
  return `${APP_BRANDING.organizationName} | ${eventConfig.eventName}`;
};
