import { APP_BRANDING } from '../config/eventConfig';
import type { CheckInActivityLog, DashboardStats } from '../types/attendance';
import type { EventConfig } from '../types/event';
import type { ParticipantRecord } from '../types/participant';
import { formatIST } from './checkInService';
import { fetchCheckInLogsFirebase } from './firebaseService';

export const calculateDashboardStats = (
  participants: ParticipantRecord[],
): DashboardStats => {
  const totalRegistered = participants.length;
  const checkedIn = participants.filter((p) => p.checkInStatus === 'checked_in').length;
  const pendingCheckIns = Math.max(0, totalRegistered - checkedIn);
  const attendancePercentage =
    totalRegistered === 0 ? 0 : Math.round((checkedIn / totalRegistered) * 1000) / 10;

  return {
    totalRegistered,
    checkedIn,
    pendingCheckIns,
    attendancePercentage,
  };
};

export const fetchActivityLogs = async (
  eventConfig: EventConfig,
): Promise<CheckInActivityLog[]> => {
  if (eventConfig.registrationDataSource === 'google_sheets') {
    return [];
  }
  return fetchCheckInLogsFirebase(eventConfig.eventId);
};

const escapeCsvCell = (value: string | number | null | undefined): string => {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
};

export const exportAttendanceCSV = (
  participants: ParticipantRecord[],
  eventConfig: EventConfig,
): void => {
  const headerMeta = [
    `Organization,${escapeCsvCell(APP_BRANDING.organizationName)} (${escapeCsvCell(APP_BRANDING.fullOrganizationName)})`,
    `Event,${escapeCsvCell(eventConfig.eventName)}`,
    `Exported At (IST),${escapeCsvCell(formatIST(new Date().toISOString()))}`,
    '',
  ];

  const columns = [
    'S.No',
    'Registration ID',
    'Participant Name',
    'Roll Number',
    'Email',
    'Mobile Number',
    'College',
    'Department',
    'Academic Year',
    'Check-in Status',
    'Check-in Time (IST)',
    'Checked-in By',
  ];

  const rows = participants.map((p, idx) =>
    [
      idx + 1,
      p.registrationId,
      p.name,
      p.rollNumber,
      p.email,
      p.mobileNumber,
      p.collegeName,
      p.department,
      p.academicYear,
      p.checkInStatus === 'checked_in' ? 'Checked In' : 'Pending',
      p.checkInTime ? formatIST(p.checkInTime) : '',
      p.checkedInByName ?? '',
    ]
      .map(escapeCsvCell)
      .join(','),
  );

  const csvContent = [...headerMeta, columns.join(','), ...rows].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const safeEventSlug = eventConfig.eventName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  link.href = url;
  link.download = `gdg-vitb-${safeEventSlug}-attendance.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};
