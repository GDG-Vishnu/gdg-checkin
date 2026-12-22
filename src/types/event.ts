export type RegistrationSource = 'firebase' | 'google_sheets';

export type FirebaseDatabaseType = 'firestore' | 'realtime_db';

export interface EventConfig {
  eventId: string;
  eventName: string;
  eventDate: string;
  eventTime: string;
  venue: string;
  eventDescription: string;
  eventLogo: string;
  organizerName: string;
  registrationDataSource: RegistrationSource;
  registrationCapacity: number | null;
  spreadsheetUrl?: string;
  spreadsheetId?: string;
  sheetName?: string;
}

export interface AppBranding {
  organizationName: string;
  fullOrganizationName: string;
  universityName: string;
  applicationName: string;
  applicationDescription: string;
  copyrightText: string;
}
