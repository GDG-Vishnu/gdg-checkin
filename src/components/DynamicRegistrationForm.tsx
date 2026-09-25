import { useState, useCallback, type FormEvent } from 'react';
import type { EventConfig, FormFieldConfig } from '../types/event';
import { submitRegistrationToFirestore, DEFAULT_FORM_FIELDS } from '../services/firestoreEventService';
import { submitFormToGAS } from '../services/googleAppsScript';
import './EventRegistration.css';

interface DynamicRegistrationFormProps {
  event: EventConfig;
  onSuccess?: (details: { registrationId: string; ticketNumber: string }) => void;
}

interface TeamMember {
  name: string;
  email: string;
  phone: string;
  branch: string;
  section: string;
}

interface AlertState {
  type: 'success' | 'error';
  title: string;
  message: string;
  registrationData?: {
    registrationId: string;
    ticketNumber: string;
  };
}

export default function DynamicRegistrationForm({ event, onSuccess }: DynamicRegistrationFormProps) {
  const fields: FormFieldConfig[] = event.formFields && event.formFields.length > 0
    ? event.formFields
    : DEFAULT_FORM_FIELDS;

  const maxTeam = event.maxTeamSize ?? event.teamSize ?? 1;
  const isTeamEvent = maxTeam > 1;

  // Initialize form state
  const [formData, setFormData] = useState<Record<string, any>>(() => {
    const initial: Record<string, any> = {};
    fields.forEach((f) => {
      initial[f.id] = f.defaultValue ?? '';
    });
    if (isTeamEvent) {
      initial.teamName = '';
      initial.teamSize = 1;
    }
    return initial;
  });

  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [alert, setAlert] = useState<AlertState | null>(null);

  // Synchronize teamMembers array when teamSize changes
  const handleTeamSizeChange = useCallback(
    (newSize: number) => {
      const extraNeeded = newSize - 1;
      setFormData((prev) => ({ ...prev, teamSize: newSize }));
      setTeamMembers((prev) => {
        if (prev.length < extraNeeded) {
          const added: TeamMember[] = Array.from({ length: extraNeeded - prev.length }, () => ({
            name: '',
            email: '',
            phone: '',
            branch: '',
            section: '',
          }));
          return [...prev, ...added];
        }
        return prev.slice(0, extraNeeded);
      });
    },
    []
  );

  const handleFieldChange = (fieldId: string, value: any) => {
    setFormData((prev) => ({ ...prev, [fieldId]: value }));
    setErrors((prev) => {
      if (prev[fieldId]) {
        const next = { ...prev };
        delete next[fieldId];
        return next;
      }
      return prev;
    });
  };

  const handleMemberChange = (index: number, key: keyof TeamMember, value: string) => {
    setTeamMembers((prev) => {
      const updated = [...prev];
      updated[index] = { ...updated[index], [key]: value };
      return updated;
    });
  };

  // Validation
  const validateForm = (): boolean => {
    const newErrors: Record<string, string> = {};

    fields.forEach((field) => {
      const val = formData[field.id];
      const strVal = String(val ?? '').trim();

      if (field.required && !strVal) {
        newErrors[field.id] = `${field.label} is required`;
      } else if (strVal) {
        if (field.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/i.test(strVal)) {
          newErrors[field.id] = 'Please enter a valid email address';
        }
        if (field.type === 'tel' && !/^\d{10}$/.test(strVal.replace(/[\s\-()]/g, ''))) {
          newErrors[field.id] = 'Please enter a valid 10-digit phone number';
        }
        if (field.validation?.pattern) {
          const regex = new RegExp(field.validation.pattern);
          if (!regex.test(strVal)) {
            newErrors[field.id] = field.validation.errorMessage || `Invalid format for ${field.label}`;
          }
        }
      }
    });

    if (isTeamEvent) {
      if (Number(formData.teamSize) > 1 && !String(formData.teamName || '').trim()) {
        newErrors.teamName = 'Team name is required for teams';
      }

      teamMembers.forEach((member, i) => {
        const num = i + 2;
        if (!member.name.trim()) newErrors[`member_${i}_name`] = `Member ${num} name is required`;
        if (!member.email.trim()) {
          newErrors[`member_${i}_email`] = `Member ${num} email is required`;
        } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/i.test(member.email.trim())) {
          newErrors[`member_${i}_email`] = `Member ${num} requires a valid email`;
        }
        if (!member.phone.trim()) {
          newErrors[`member_${i}_phone`] = `Member ${num} phone is required`;
        } else if (!/^\d{10}$/.test(member.phone.replace(/[\s\-()]/g, ''))) {
          newErrors[`member_${i}_phone`] = `Member ${num} requires a 10-digit phone`;
        }
      });
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAlert(null);

    if (!validateForm()) {
      setAlert({
        type: 'error',
        title: 'Validation Error',
        message: 'Please fix the highlighted errors in the form before submitting.',
      });
      return;
    }

    setIsSubmitting(true);

    try {
      // 1. Submit directly to Firestore (csbs-events-2)
      const firestoreRes = await submitRegistrationToFirestore(
        event.id,
        event.eventName,
        formData,
        teamMembers
      );

      // 2. Sync with Google Apps Script for email confirmations (if configured)
      submitFormToGAS({
        leaderName: formData.leaderName || formData.name || 'Participant',
        email: formData.email || '',
        phone: formData.phone || '',
        branch: formData.branch || '',
        section: formData.section || '',
        teamName: formData.teamName || '',
        teamSize: Number(formData.teamSize || 1),
        teamMembers,
        eventName: event.eventName,
        eventDescription: event.eventDescription,
      }).catch((gasErr) => console.warn('Google Apps Script sync warning:', gasErr));

      setAlert({
        type: 'success',
        title: 'Registration Successful! 🎉',
        message: `You have successfully registered for ${event.eventName}. Your ticket code is ready.`,
        registrationData: {
          registrationId: firestoreRes.registrationId,
          ticketNumber: firestoreRes.ticketNumber,
        },
      });

      if (onSuccess) {
        onSuccess({
          registrationId: firestoreRes.registrationId,
          ticketNumber: firestoreRes.ticketNumber,
        });
      }
    } catch (err: any) {
      setAlert({
        type: 'error',
        title: 'Submission Failed',
        message: err.message || 'Failed to submit registration. Please try again.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="dynamic-form-wrapper">
      {alert && (
        <div className={`form-alert form-alert-${alert.type}`}>
          <div className="alert-content">
            <h4>{alert.title}</h4>
            <p>{alert.message}</p>
            {alert.registrationData && (
              <div className="alert-ticket-badge">
                <span>Ticket Number: <strong>{alert.registrationData.ticketNumber}</strong></span>
                <span>Ref ID: <strong>{alert.registrationData.registrationId}</strong></span>
              </div>
            )}
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="registration-form" noValidate>
        {/* Dynamic Form Fields */}
        <div className="form-grid">
          {fields.map((field) => {
            const fieldError = errors[field.id];
            return (
              <div key={field.id} className={`form-group ${field.type === 'textarea' ? 'full-width' : ''}`}>
                <label htmlFor={field.id}>
                  {field.label} {field.required && <span className="required-star">*</span>}
                </label>

                {field.type === 'textarea' ? (
                  <textarea
                    id={field.id}
                    rows={4}
                    placeholder={field.placeholder || ''}
                    value={formData[field.id] || ''}
                    onChange={(e) => handleFieldChange(field.id, e.target.value)}
                    className={fieldError ? 'input-error' : ''}
                  />
                ) : field.type === 'select' ? (
                  <select
                    id={field.id}
                    value={formData[field.id] || ''}
                    onChange={(e) => handleFieldChange(field.id, e.target.value)}
                    className={fieldError ? 'input-error' : ''}
                  >
                    <option value="">Select {field.label}</option>
                    {(field.options || []).map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                ) : field.type === 'radio' ? (
                  <div className="radio-group">
                    {(field.options || []).map((opt) => (
                      <label key={opt} className="radio-label">
                        <input
                          type="radio"
                          name={field.id}
                          value={opt}
                          checked={formData[field.id] === opt}
                          onChange={(e) => handleFieldChange(field.id, e.target.value)}
                        />
                        <span>{opt}</span>
                      </label>
                    ))}
                  </div>
                ) : (
                  <input
                    id={field.id}
                    type={field.type}
                    placeholder={field.placeholder || ''}
                    value={formData[field.id] || ''}
                    onChange={(e) => handleFieldChange(field.id, e.target.value)}
                    className={fieldError ? 'input-error' : ''}
                  />
                )}

                {field.helpText && <small className="field-help">{field.helpText}</small>}
                {fieldError && <span className="error-message">{fieldError}</span>}
              </div>
            );
          })}
        </div>

        {/* Dynamic Team Member Management for Team Events */}
        {isTeamEvent && (
          <div className="team-section">
            <h3 className="section-title">👥 Team Information</h3>
            <div className="form-grid">
              <div className="form-group">
                <label htmlFor="teamSize">Team Size *</label>
                <select
                  id="teamSize"
                  value={formData.teamSize || 1}
                  onChange={(e) => handleTeamSizeChange(Number(e.target.value))}
                >
                  {Array.from({ length: maxTeam }, (_, i) => i + 1).map((num) => (
                    <option key={num} value={num}>
                      {num} {num === 1 ? 'Member (Solo)' : 'Members'}
                    </option>
                  ))}
                </select>
              </div>

              {Number(formData.teamSize) > 1 && (
                <div className="form-group">
                  <label htmlFor="teamName">Team Name *</label>
                  <input
                    id="teamName"
                    type="text"
                    placeholder="Enter team name"
                    value={formData.teamName || ''}
                    onChange={(e) => handleFieldChange('teamName', e.target.value)}
                    className={errors.teamName ? 'input-error' : ''}
                  />
                  {errors.teamName && <span className="error-message">{errors.teamName}</span>}
                </div>
              )}
            </div>

            {/* Additional Team Members */}
            {teamMembers.map((member, i) => {
              const num = i + 2;
              return (
                <div key={i} className="team-member-card">
                  <h4>Member {num}</h4>
                  <div className="form-grid">
                    <div className="form-group">
                      <label>Full Name *</label>
                      <input
                        type="text"
                        placeholder={`Member ${num} Name`}
                        value={member.name}
                        onChange={(e) => handleMemberChange(i, 'name', e.target.value)}
                        className={errors[`member_${i}_name`] ? 'input-error' : ''}
                      />
                      {errors[`member_${i}_name`] && (
                        <span className="error-message">{errors[`member_${i}_name`]}</span>
                      )}
                    </div>

                    <div className="form-group">
                      <label>Email *</label>
                      <input
                        type="email"
                        placeholder={`Member ${num} Email`}
                        value={member.email}
                        onChange={(e) => handleMemberChange(i, 'email', e.target.value)}
                        className={errors[`member_${i}_email`] ? 'input-error' : ''}
                      />
                      {errors[`member_${i}_email`] && (
                        <span className="error-message">{errors[`member_${i}_email`]}</span>
                      )}
                    </div>

                    <div className="form-group">
                      <label>Phone *</label>
                      <input
                        type="tel"
                        placeholder={`Member ${num} Phone`}
                        value={member.phone}
                        onChange={(e) => handleMemberChange(i, 'phone', e.target.value)}
                        className={errors[`member_${i}_phone`] ? 'input-error' : ''}
                      />
                      {errors[`member_${i}_phone`] && (
                        <span className="error-message">{errors[`member_${i}_phone`]}</span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <button type="submit" className="submit-btn" disabled={isSubmitting}>
          {isSubmitting ? 'Submitting Registration...' : '🚀 Complete Registration'}
        </button>
      </form>
    </div>
  );
}
