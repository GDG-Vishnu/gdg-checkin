export type CheckInStatus = 'checked_in' | 'pending';

export interface ParticipantMember {
  name: string;
  email: string;
  phone?: string;
  branch?: string;
  section?: string;
  isLeader?: boolean;
}

export interface ParticipantRecord {
  serialNumber: number;
  participantId: string;
  registrationId: string;
  ticketNumber?: string;
  teamName?: string;
  teamSize?: number;
  members?: ParticipantMember[];
  qrToken?: string;
  qrCodeUrl?: string;
  ticketEmailSent?: boolean;
  ticketSentAt?: string | null;
  eventId: string;
  name: string;
  rollNumber: string;
  email: string;
  mobileNumber: string;
  collegeName: string;
  department: string;
  academicYear: string;
  registrationDate: string;
  checkInStatus: CheckInStatus;
  checkInTime: string | null;
  checkedInByUid: string | null;
  checkedInByName: string | null;
  checkInMethod?: 'qr' | 'manual' | null;
  raw?: Record<string, unknown>;
}

export type ParticipantSortField =
  | 'serialNumber'
  | 'name'
  | 'rollNumber'
  | 'registrationDate'
  | 'checkInTime';

export type SortDirection = 'asc' | 'desc';

export interface ParticipantFilter {
  search: string;
  department: string;
  academicYear: string;
  status: 'all' | CheckInStatus;
  sortBy: ParticipantSortField;
  sortDir: SortDirection;
}
