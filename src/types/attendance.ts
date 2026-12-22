export type CheckInMethod = 'qr' | 'manual';

export interface CheckInRecord {
  eventId: string;
  participantId: string;
  registrationId: string;
  participantName: string;
  rollNumber: string;
  status: 'checked_in' | 'undone';
  checkedInAt: string;
  checkedInByUid: string;
  checkedInByName: string;
  method: CheckInMethod;
}

export interface CheckInActivityLog {
  id: string;
  eventId: string;
  participantId: string;
  registrationId: string;
  participantName: string;
  rollNumber: string;
  action: 'check_in' | 'undo_check_in';
  method: CheckInMethod;
  performedByUid: string;
  performedByName: string;
  performedAt: string;
}

export type CheckInOutcome =
  | 'success'
  | 'already_checked_in'
  | 'not_found'
  | 'wrong_event'
  | 'unauthorized'
  | 'error';

export interface CheckInResult {
  outcome: CheckInOutcome;
  message: string;
  participant?: {
    participantId: string;
    registrationId: string;
    name: string;
    rollNumber: string;
    email?: string;
    department?: string;
    academicYear?: string;
    checkInTime?: string | null;
    checkedInByName?: string | null;
  };
}

export interface DashboardStats {
  totalRegistered: number;
  checkedIn: number;
  pendingCheckIns: number;
  attendancePercentage: number;
}

export interface SendTicketResult {
  sent: boolean;
  message: string;
  recipientEmail?: string;
  ticketNumber?: string;
}

export interface BatchTicketResult {
  sent: number;
  skipped: number;
  failed: number;
  total: number;
  message: string;
}
