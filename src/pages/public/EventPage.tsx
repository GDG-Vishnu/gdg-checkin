/**
 * Public Dynamic Event Page — reusable event registration platform.
 *
 * Reads eventId from URL params (/register/:eventId or /event/:id),
 * queries THIS website's Firestore project (csbs-events-2),
 * renders dynamic event details, and generates a dynamic registration form.
 */
import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { getEventFromFirestore, subscribeToEventInFirestore, getAllEventsFromFirestore } from '../../services/firestoreEventService';
import { getEventById } from '../../services/eventService';
import { fetchRegisteredSlots, getRegistrationStatus } from '../../services/googleAppsScript';
import DynamicRegistrationForm from '../../components/DynamicRegistrationForm';
import type { EventConfig } from '../../types/event';
import './EventPage.css';

export default function EventPage() {
  const params = useParams<{ eventId?: string; id?: string }>();
  const targetId = (params.eventId || params.id || '').trim();

  /* State */
  const [event, setEvent] = useState<EventConfig | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [registeredCount, setRegisteredCount] = useState(0);

  /* Global Admin Registration Status (Start / Stop Control) */
  const [adminRegOpen, setAdminRegOpen] = useState(true);

  /* ── 1. Fetch & Subscribe to Dynamic Event Data ─────── */
  useEffect(() => {
    let isMounted = true;
    setIsLoading(true);

    const loadEventData = async () => {
      try {
        let evt: EventConfig | null = null;
        if (targetId) {
          // A. Try loading directly from Firestore (csbs-events-2)
          evt = await getEventFromFirestore(targetId);

          // B. Fallback to eventService (GAS/local) if not found in Firestore doc
          if (!evt) {
            evt = await getEventById(targetId);
          }
        } else {
          // No targetId -> search for active published event from Firestore
          const allEvents = await getAllEventsFromFirestore();
          const activeEvt = allEvents.find((e) => e.registrationOpen && e.isActive);
          if (activeEvt) {
            evt = activeEvt;
          }
        }

        if (!isMounted) return;

        if (evt && evt.isActive !== false) {
          setEvent(evt);
          setNotFound(false);
        } else {
          setEvent(null);
          setNotFound(true);
        }
      } catch (error) {
        console.error('Error loading dynamic event:', error);
        if (isMounted) {
          setEvent(null);
          setNotFound(true);
        }
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };

    loadEventData();

    // Setup real-time listener if targetId is provided
    let unsubscribe: (() => void) | null = null;
    if (targetId) {
      subscribeToEventInFirestore(targetId, (updatedEvt) => {
        if (!isMounted) return;
        if (updatedEvt && updatedEvt.isActive !== false) {
          setEvent(updatedEvt);
          setNotFound(false);
        }
      }).then((unsub) => {
        unsubscribe = unsub;
      });
    }

    return () => {
      isMounted = false;
      if (unsubscribe) unsubscribe();
    };
  }, [targetId]);

  /* ── 2. Fetch Registration Slot Count & Status ──────── */
  useEffect(() => {
    if (!event) return;
    let isMounted = true;

    fetchRegisteredSlots(event.eventId || event.id, event.spreadsheetId)
      .then((count) => {
        if (isMounted) setRegisteredCount(count);
      })
      .catch((err) => console.warn('Failed to fetch slot count:', err));

    getRegistrationStatus()
      .then((status) => {
        if (isMounted) setAdminRegOpen(status.registrationOpen);
      })
      .catch(() => {
        if (isMounted) setAdminRegOpen(true);
      });

    return () => {
      isMounted = false;
    };
  }, [event]);

  /* ── Render Loading State ───────────────────────────── */
  if (isLoading) {
    return (
      <div className="event-page-loading">
        <div className="loading-spinner" />
        <p>Loading event registration details...</p>
      </div>
    );
  }

  /* ── Render Event Not Found / No Active Event State ──── */
  if (notFound || !event) {
    return (
      <div className="event-page-not-found">
        <div className="not-found-card">
          <div className="not-found-icon">🎟️</div>
          <h2>NO EVENTS ARE CURRENTLY AVAILABLE</h2>
          <p>
            {targetId
              ? `The event "${targetId}" could not be found or registration is currently disabled.`
              : 'There are currently no active event registrations open. Please check back soon or follow CSBS Department announcements for upcoming events!'}
          </p>
          <Link to="/" className="back-home-btn" onClick={() => window.location.reload()}>
            🔄 Refresh Status
          </Link>
        </div>
      </div>
    );
  }


  // Calculate registration status
  const isRegistrationClosed =
    !adminRegOpen ||
    event.registrationOpen === false ||
    event.status === 'closed' ||
    event.status === 'cancelled' ||
    event.status === 'ended';

  const totalSlots = event.totalSlots || 500;
  const remainingSlots = Math.max(0, totalSlots - registeredCount);
  const slotsPercent = Math.min(100, Math.round((registeredCount / totalSlots) * 100));

  return (
    <div className="event-page">
      {/* ===== Header / Hero ===== */}
      <header className="event-header">
        <div className="header-badge">
          <span className="badge-pulse" />
          CSBS Tech Events 2026
        </div>

        <h1 className="event-title">{event.eventName}</h1>
        {event.tagline && <p className="event-tagline">{event.tagline}</p>}

        {/* Key Event Details Pills */}
        <div className="event-meta-bar">
          <div className="meta-pill">
            <span className="meta-icon">📅</span>
            <span>{event.date || 'March 4–5, 2026'}</span>
          </div>
          {event.time && (
            <div className="meta-pill">
              <span className="meta-icon">⏰</span>
              <span>{event.time}</span>
            </div>
          )}
          <div className="meta-pill">
            <span className="meta-icon">📍</span>
            <span>{event.venue || 'C Block, VIT Campus'}</span>
          </div>
          <div className="meta-pill">
            <span className="meta-icon">👥</span>
            <span>
              {event.maxTeamSize && event.maxTeamSize > 1
                ? `Teams of ${event.minTeamSize || 1}–${event.maxTeamSize}`
                : 'Solo Participation'}
            </span>
          </div>
        </div>
      </header>

      {/* ===== Main Content Grid ===== */}
      <div className="event-container">
        {/* Left Column — Event Info & Rules */}
        <aside className="event-info-sidebar">
          {/* Optional Banner Image */}
          {event.bannerUrl && (
            <div className="event-banner-card">
              <img src={event.bannerUrl} alt={event.eventName} className="event-banner-img" />
            </div>
          )}

          {/* Description */}
          <div className="info-card">
            <h3>📌 About the Event</h3>
            <div className="description-text">
              {event.eventDescription.split('\n').map((paragraph, idx) => (
                <p key={idx}>{paragraph}</p>
              ))}
            </div>
          </div>

          {/* Slots Availability Card */}
          <div className="info-card slots-card">
            <h3>🎟️ Registration Availability</h3>
            <div className="slots-progress-bar">
              <div className="slots-progress-fill" style={{ width: `${slotsPercent}%` }} />
            </div>
            <div className="slots-stats">
              <span>{registeredCount} Registered</span>
              <span className="slots-remaining">{remainingSlots} Slots Left</span>
            </div>
          </div>

          {/* Event Rules / Instructions if present */}
          {event.rules && event.rules.length > 0 && (
            <div className="info-card rules-card">
              <h3>📜 Event Rules & Instructions</h3>
              <ul>
                {event.rules.map((rule, idx) => (
                  <li key={idx}>{rule}</li>
                ))}
              </ul>
            </div>
          )}
        </aside>

        {/* Right Column — Registration Form or Closed Notice */}
        <main className="event-form-area">
          <div className="form-card">
            <div className="form-card-header">
              <h2>📝 Registration Form</h2>
              <span className={`status-badge ${isRegistrationClosed ? 'closed' : 'open'}`}>
                {isRegistrationClosed ? 'CLOSED' : 'OPEN'}
              </span>
            </div>

            {isRegistrationClosed ? (
              <div className="registration-closed-box">
                <div className="closed-icon">⏸️</div>
                <h3>Registrations Are Currently Closed</h3>
                <p>
                  Registrations for <strong>{event.eventName}</strong> are not accepting responses at this time.
                  Please check back later or contact the event organizers.
                </p>
              </div>
            ) : (
              <DynamicRegistrationForm event={event} />
            )}
          </div>
        </main>
      </div>

      {/* Footer */}
      <footer className="event-footer">
        <p>© {new Date().getFullYear()} CSBS Department • Vishnu Institute of Technology</p>
      </footer>
    </div>
  );
}
