/**
 * Supported field types for dynamic event registration forms.
 */
export type FieldType =
  | 'text'
  | 'email'
  | 'tel'
  | 'number'
  | 'textarea'
  | 'select'
  | 'radio'
  | 'checkbox'
  | 'date'
  | 'file';

/**
 * Custom validation configuration for a form field.
 */
export interface FormFieldValidation {
  pattern?: string;
  min?: number;
  max?: number;
  minLength?: number;
  maxLength?: number;
  errorMessage?: string;
}

/**
 * Configuration schema for a single dynamic form field.
 */
export interface FormFieldConfig {
  id: string;
  label: string;
  type: FieldType;
  required?: boolean;
  placeholder?: string;
  options?: string[];
  defaultValue?: string | boolean | string[];
  validation?: FormFieldValidation;
  helpText?: string;
}

/**
 * Dynamic event configuration — loaded from Firestore (csbs-events-2).
 */
export interface EventConfig {
  /** Unique identifier (e.g. "abc123" or "evt_1708..._abc") */
  id: string;
  /** Alternative alias for ID */
  eventId?: string;
  /** Display name for the event */
  eventName: string;
  /** Short tagline/catchphrase */
  tagline?: string;
  /** Detailed description shown on the event page */
  eventDescription: string;
  /** Human-readable event dates (e.g. "March 4–5, 2026") */
  date?: string;
  /** Time of the event (e.g. "09:00 AM IST") */
  time?: string;
  /** Venue/Location (e.g. "C Block, VIT Campus") */
  venue?: string;
  /** Banner or poster image URL */
  bannerUrl?: string;
  /** Maximum number of registration slots */
  totalSlots: number;
  /** Minimum team size (default 1) */
  minTeamSize?: number;
  /** Maximum team size (1 = solo). Form generates dynamic member fields when > 1 */
  maxTeamSize?: number;
  /** Legacy team size field */
  teamSize: number;
  /** Registration open status toggle */
  registrationOpen?: boolean;
  /** Detailed event status */
  status?: 'open' | 'closed' | 'upcoming' | 'cancelled' | 'ended';
  /** Registration deadline timestamp or readable date */
  registrationDeadline?: string;
  /** Event rules or instructions array */
  rules?: string[];
  /** Dynamic form fields schema configuration */
  formFields?: FormFieldConfig[];
  /** Optional Google Sheets Spreadsheet ID for synchronization */
  spreadsheetId?: string;
  /** ISO timestamp when the event was created */
  createdAt: string;
  /** Whether the event is publicly active */
  isActive: boolean;
}

export interface PitchDetails {
  problemStatement?: string;
  proposedSolution?: string;
  targetUsers?: string;
  businessModel?: string;
  revenueModel?: string;
  marketPotential?: string;
  scalability?: string;
  prototypeConfirmed?: boolean;
}

/**
 * Registration submission record saved to Firestore.
 */
export interface RegistrationSubmission {
  id?: string;
  registrationId: string;
  eventId: string;
  eventName: string;
  submittedAt: string;
  ticketNumber: string;
  formData: Record<string, any>;
  teamMembers?: Array<Record<string, any>>;
  pitchDetails?: PitchDetails | Record<string, any>;
  verified?: boolean;
}

