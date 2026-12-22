# GDG VITB Check-in

**Event Check-in and Attendance Management Platform** for **Google Developer Groups On Campus — Vishnu Institute of Technology, Bhimavaram (GDG VITB)**.

Built as a mobile-first, real-time check-in portal for authorized GDG VITB organizers to validate participant QR passes, manage attendance across multiple devices, and dispatch event tickets.

---

## Features

- **Authorized Google Sign-In**: Firebase Authentication with Google Sign-In restricted to verified organizers in the Firestore `admins` collection (`admin1`–`admin5` and Super Admin-managed entries), backed by `firestore.rules`.
- **QR Code & Manual Check-in**:
  - Camera-based QR scanner (`html5-qrcode`) with adaptive mobile viewfinder sizing and cross-event validation.
  - Manual search by Ticket ID, Roll Number, Name, or Email Address.
  - Instant **Send Email** resend option when a participant's QR fails validation at the desk.
- **Google Sheets & Firebase Integration**:
  - Configurable registration source (`VITE_REGISTRATION_SOURCE=google_sheets` or `firebase`).
  - Reads registrations from Google Sheets (`gviz/tq` or Google Apps Script `getRegistrations`) and records atomic, duplicate-safe attendance updates.
  - Supports single and batch QR ticket emails via Google Apps Script (`sendSingleTicket`, `sendTicketsFromSheet`) while writing `Ticket ID`, `Verified`, and `Attendance` directly in the spreadsheet.
- **Real-Time Dashboard & Attendance Export**:
  - Live metrics: Total Registered, Checked In, Pending Check-ins, Attendance Percentage, and recent check-ins (IST).
  - Filterable participant cards (`All`, `Verified`, `Not Attended`, Department, Academic Year, Sorting).
  - Super Admin CSV attendance export and check-in undo support.
- **Mobile-First Design**:
  - Collapsible desktop sidebar and 5-tab mobile bottom navigation (`Dashboard`, `Participants`, `Scan QR`, `Attendance`, `Profile`).
  - Persistent login session (`browserLocalPersistence` with mobile redirect fallback) and `ErrorBoundary` recovery.

---

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite 7, React Router DOM 7
- **Authentication & Database**: Firebase (`firebase` v12 — Auth & Firestore / Realtime Database)
- **QR Scanner**: `html5-qrcode`
- **Spreadsheet & Ticket Mailer**: Google Sheets + Google Apps Script (`apps-script/Code.gs`)

---

## Project Structure

```text
├── apps-script/
│   ├── Code.gs                 # Google Apps Script ticket mailer & sheet sync handlers
│   └── appsscript.json
├── public/
│   ├── gdg-favicon.svg
│   └── manifest.webmanifest    # PWA manifest
├── src/
│   ├── components/
│   │   ├── layout/AppShell.tsx # Desktop sidebar + mobile bottom navigation
│   │   ├── ui/                 # Icons, ConfirmDialog, ErrorBoundary
│   │   └── ProtectedRoute.tsx
│   ├── config/eventConfig.ts   # Centralized branding, admin defaults & event config
│   ├── context/                # AuthContext, EventDataContext, ToastContext
│   ├── pages/                  # Login, Dashboard, Participants, CheckIn, Attendance, Settings
│   ├── services/               # authService, checkInService, googleSheetsService, firebaseService, ticketService, etc.
│   └── types/                  # TypeScript interfaces
├── .env.example                # Environment variable template
├── firebase.json               # Firebase Hosting & headers config
└── firestore.rules             # Firestore security rules for admins & attendance
```

---

## Setup & Configuration

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env` (never commit `.env` to Git):

```bash
cp .env.example .env
```

Fill in:
- **Event Settings**: `VITE_EVENT_ID`, `VITE_EVENT_NAME`, `VITE_EVENT_DATE`, `VITE_EVENT_TIME`, `VITE_EVENT_VENUE`, `VITE_EVENT_ORGANIZER`
- **Data Source**: `VITE_REGISTRATION_SOURCE` (`google_sheets` or `firebase`)
- **Firebase Web Config**: `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`
- **Google Sheets / Apps Script**: `VITE_GOOGLE_SHEET_URL`, `VITE_GOOGLE_SHEET_ID`, `VITE_GOOGLE_SHEET_NAME`, `VITE_GOOGLE_APPS_SCRIPT_URL`

### 3. Configure Firebase

1. Enable **Google Sign-In** in **Firebase Console → Authentication → Sign-in method**.
2. Create a Firestore database and deploy [firestore.rules](firestore.rules):
   ```bash
   firebase deploy --only firestore:rules
   ```
3. Authorized admins are stored in the Firestore `admins` collection (`admin1`–`admin5`).

### 4. Configure Google Apps Script (If Using Google Sheets)

1. Open your Google Apps Script project and paste [apps-script/Code.gs](apps-script/Code.gs).
2. Ensure the deploying Google account has Editor access to the target Google Spreadsheet.
3. Deploy as **Web app** (`Execute as: Me`, `Who has access: Anyone`) and set the `/exec` URL in `VITE_GOOGLE_APPS_SCRIPT_URL`.

---

## Scripts

```bash
npm run dev       # Start local Vite dev server
npm run lint      # Run ESLint
npm run build     # Type-check (tsc -b) and build production bundle into dist/
npm run preview   # Preview production build locally
```

---

## Security Notes

- Never commit `.env`, `.env.local`, service account JSON files, or private keys.
- Authorization is enforced server-side via [firestore.rules](firestore.rules) and verified against Firebase Authentication tokens.
