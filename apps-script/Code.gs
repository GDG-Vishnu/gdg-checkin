const SHEET_ID = "1PTDDADi_ZVJdeWBnFPAEKegzWUJnXZBrA6LlDDWgov4";
const DEFAULT_SHEET_GID = 1073848492;
const REGISTRATION_SHEET_NAME = "Registration Logs";
const TEST_SHEET_NAME = "TEST";

const DEFAULT_WORKSHOP = {
  eventName: "Cloud Workshop",
  date: "23 Dec 2026",
  time: "09:00 AM – 05:00 PM",
  venue: "C-Block First Floor Seminar Hall, Vishnu Institute of Technology",
  highlights:
    "Cloud Computing fundamentals, cloud infrastructure, cloud-based services, deployment, and hands-on activities.",
};

function doGet() {
  return jsonOut({
    status: "ok",
    service: "GDG VITB Cloud Workshop Ticket Mailer",
    supportsSheetSync: true,
    remainingDailyQuota: MailApp.getRemainingDailyQuota(),
  });
}

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      throw new Error("Missing request body");
    }

    const data = JSON.parse(e.postData.contents);
    const action = data.action;

    if (action === "ping") {
      return jsonOut({ status: "ok", message: "Ticket script reachable", supportsSheetSync: true });
    }

    if (action === "sendSingleTicket") {
      const mail = String(data.mail || "").trim();
      const name = String(data.name || "").trim();
      const eventName = String(
        data.eventName || DEFAULT_WORKSHOP.eventName,
      ).trim();
      const date =
        !data.date || data.date === "TBD"
          ? DEFAULT_WORKSHOP.date
          : String(data.date).trim();
      const time = String(data.time || DEFAULT_WORKSHOP.time).trim();
      const venue =
        !data.venue || data.venue === "TBD"
          ? DEFAULT_WORKSHOP.venue
          : String(data.venue).trim();
      const ticketId = String(
        data.ticketId || data.userId || generateTicketId(eventName, mail),
      ).trim();

      if (!mail || !name || !eventName) {
        throw new Error("Missing required fields: mail, name, or eventName");
      }

      sendTickets(mail, name, date, eventName, ticketId, venue, time);
      saveTicketIdToRegistrationLogs(
        data.sheetName,
        data.spreadsheetUrl || data.spreadsheetId,
        {
          name,
          mail,
          eventName,
          date,
          ticketId,
          status: "Ticket Sent ✅",
        },
      );

      return jsonOut({
        status: "success",
        message: "Ticket sent to " + mail,
        ticketId: ticketId,
      });
    }

    if (action === "sendTicketsFromSheet") {
      const summary = sendTicketsFromSheet(
        data.sheetName,
        data.eventName || DEFAULT_WORKSHOP.eventName,
        data.eventDate || DEFAULT_WORKSHOP.date,
        data.venue || DEFAULT_WORKSHOP.venue,
        data.time || DEFAULT_WORKSHOP.time,
        data.spreadsheetUrl || data.spreadsheetId,
      );

      return jsonOut({
        status: "success",
        message: "Bulk tickets processed",
        summary: summary,
      });
    }

    if (action === "testSendTicketsFromSheet") {
      const summary = testSendTicketsFromSheet(
        data.eventName || DEFAULT_WORKSHOP.eventName,
        data.eventDate || DEFAULT_WORKSHOP.date,
        data.venue || DEFAULT_WORKSHOP.venue,
        data.time || DEFAULT_WORKSHOP.time,
      );

      return jsonOut({
        status: "success",
        message: "Test bulk tickets processed",
        summary: summary,
      });
    }

    if (action === "testSingleTicket") {
      testSendTicket();

      return jsonOut({
        status: "success",
        message: "Test Cloud Workshop ticket sent",
      });
    }

    if (action === "getRegistrations") {
      const records = getRegistrationsFromSheet(
        data.sheetName,
        data.spreadsheetUrl || data.spreadsheetId,
      );
      return jsonOut({
        status: "success",
        message: "Registrations retrieved",
        data: records,
      });
    }

    if (action === "verifyTicket") {
      const result = verifyTicketInSheet(data);
      return jsonOut({
        status: result.found ? "success" : "error",
        message: result.message,
        data: result,
      });
    }

    if (action === "setVerification") {
      const result = setVerificationInSheet(data);
      return jsonOut({
        status: result.found ? "success" : "error",
        message: result.message,
        data: result,
      });
    }

    throw new Error("Invalid action: " + action);
  } catch (err) {
    return jsonOut({
      status: "error",
      message: err && err.message ? err.message : err.toString(),
    });
  }
}

function jsonOut(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(
    ContentService.MimeType.JSON,
  );
}

function extractSheetId(urlOrId) {
  const raw = String(urlOrId || "").trim();
  if (!raw) return SHEET_ID;
  const match = raw.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/i);
  return match && match[1] ? match[1] : raw;
}

function extractSheetGid(urlOrId) {
  const raw = String(urlOrId || "").trim();
  if (!raw) return DEFAULT_SHEET_GID;
  const match = raw.match(/[?#&]gid=(\d+)/i);
  return match && match[1] ? Number(match[1]) : DEFAULT_SHEET_GID;
}

function resolveTargetSheet(sheetName, spreadsheetUrlOrId) {
  const targetId = extractSheetId(spreadsheetUrlOrId);
  const targetGid = extractSheetGid(spreadsheetUrlOrId);
  const spreadsheet = SpreadsheetApp.openById(targetId);
  const sheets = spreadsheet.getSheets();

  // 1. Match exact tab by GID if present
  if (targetGid) {
    for (let i = 0; i < sheets.length; i++) {
      if (sheets[i].getSheetId() === targetGid) {
        return sheets[i];
      }
    }
  }

  // 2. Match by explicit sheetName
  const preferred = String(sheetName || REGISTRATION_SHEET_NAME).trim();
  if (preferred) {
    const named = spreadsheet.getSheetByName(preferred);
    if (named) return named;
  }
  const fallbackReg = spreadsheet.getSheetByName(REGISTRATION_SHEET_NAME);
  if (fallbackReg) return fallbackReg;

  if (!sheets || sheets.length === 0) {
    throw new Error("No sheets found in spreadsheet");
  }
  return sheets[0];
}

function findHeaderIndex(headers, patterns) {
  for (let i = 0; i < headers.length; i++) {
    const norm = String(headers[i] || "")
      .trim()
      .toLowerCase()
      .replace(/[_-]+/g, " ");
    for (let p = 0; p < patterns.length; p++) {
      if (patterns[p].test(norm)) return i;
    }
  }
  return -1;
}

function generateTicketId(eventName, mail, rowHint) {
  const code = String(eventName || "EVT")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .substring(0, 6) || "EVT";
  const prefix = String(mail || "USER")
    .split("@")[0]
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(-4) || "0001";
  const suffix = rowHint ? String(rowHint) : String(Date.now()).slice(-4);
  return `GDG-${code}-${prefix}-${suffix}`;
}

function ensureRegistrationColumns(sheet) {
  let lastCol = sheet.getLastColumn();
  if (lastCol < 1) {
    sheet.appendRow([
      "Timestamp",
      "Name",
      "Email",
      "Event Name",
      "Event Date",
      "Status",
      "Ticket ID",
      "Verified",
      "Attendance",
    ]);
    lastCol = sheet.getLastColumn();
  }

  let headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];

  const ensureCol = (patterns, headerLabel) => {
    let idx = findHeaderIndex(headers, patterns);
    if (idx === -1) {
      lastCol++;
      sheet.getRange(1, lastCol).setValue(headerLabel).setFontWeight("bold");
      idx = lastCol - 1;
      headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
    }
    return idx;
  };

  const ticketIdIdx = ensureCol(
    [/^ticket[\s_-]*id$/, /ticket[\s_-]*(?:number|no)/, /user[\s_-]*id/, /userid/],
    "Ticket ID",
  );
  const verifiedIdx = ensureCol([/^verified$/, /^is verified$/], "Verified");
  const attendanceIdx = ensureCol([/^attendance$/], "Attendance");
  const statusIdx = ensureCol([/^status$/], "Status");

  return {
    headers,
    ticketIdIdx,
    verifiedIdx,
    attendanceIdx,
    statusIdx,
  };
}

function getColumnMap(headers) {
  return {
    ticketIdIdx: findHeaderIndex(headers, [
      /ticket[\s_-]*id/,
      /ticket[\s_-]*(?:number|no)/,
      /user[\s_-]*id/,
      /userid/,
      /pass[\s_-]*id/,
    ]),
    nameIdx: findHeaderIndex(headers, [/name/]),
    emailIdx: findHeaderIndex(headers, [/email/, /mail/]),
    eventNameIdx: findHeaderIndex(headers, [/event[\s_-]*name/]),
    eventDateIdx: findHeaderIndex(headers, [/event[\s_-]*date/, /^date$/]),
    statusIdx: findHeaderIndex(headers, [/^status$/]),
    rollIdx: findHeaderIndex(headers, [/roll/, /reg(?:istration)?[\s_-]*no/, /student[\s_-]*id/]),
    phoneIdx: findHeaderIndex(headers, [/mobile/, /phone/, /contact/]),
    deptIdx: findHeaderIndex(headers, [/department/, /branch/, /dept/]),
    yearIdx: findHeaderIndex(headers, [/academic[\s_-]*year/, /^year$/]),
    timestampIdx: findHeaderIndex(headers, [/timestamp/, /submitted/]),
  };
}

function saveTicketIdToRegistrationLogs(sheetName, spreadsheetUrlOrId, entry) {
  const sheet = resolveTargetSheet(sheetName, spreadsheetUrlOrId);
  const sysCols = ensureRegistrationColumns(sheet);
  const cols = getColumnMap(sysCols.headers);

  const lastRow = sheet.getLastRow();
  const cleanMail = String(entry.mail || "").trim().toLowerCase();
  const cleanEvent = String(entry.eventName || "").trim().toLowerCase();

  if (lastRow > 1) {
    const rows = sheet.getRange(2, 1, lastRow - 1, sheet.getLastColumn()).getValues();
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const rowMail = cols.emailIdx !== -1 ? String(row[cols.emailIdx] || "").trim().toLowerCase() : "";
      const rowEvent = cols.eventNameIdx !== -1 ? String(row[cols.eventNameIdx] || "").trim().toLowerCase() : "";
      const rowTicket = String(row[sysCols.ticketIdIdx] || "").trim();

      const matchesTicket = rowTicket && rowTicket === entry.ticketId;
      const matchesMailAndEvent =
        rowMail === cleanMail && (!cleanEvent || !rowEvent || rowEvent === cleanEvent);

      if (matchesTicket || matchesMailAndEvent) {
        const rowIndex = i + 2;
        sheet.getRange(rowIndex, sysCols.ticketIdIdx + 1).setValue(entry.ticketId);
        if (sysCols.statusIdx !== -1) {
          sheet.getRange(rowIndex, sysCols.statusIdx + 1).setValue(entry.status || "Ticket Sent ✅");
        }
        return;
      }
    }
  }

  // Append a new row if the participant wasn't already in Registration Logs
  const newRow = new Array(sysCols.headers.length).fill("");
  if (cols.timestampIdx !== -1) newRow[cols.timestampIdx] = new Date();
  if (cols.nameIdx !== -1) newRow[cols.nameIdx] = entry.name;
  if (cols.emailIdx !== -1) newRow[cols.emailIdx] = entry.mail;
  if (cols.eventNameIdx !== -1) newRow[cols.eventNameIdx] = entry.eventName;
  if (cols.eventDateIdx !== -1) newRow[cols.eventDateIdx] = entry.date;
  newRow[sysCols.statusIdx] = entry.status || "Ticket Sent ✅";
  newRow[sysCols.ticketIdIdx] = entry.ticketId;
  newRow[sysCols.verifiedIdx] = "FALSE";
  newRow[sysCols.attendanceIdx] = "No";
  sheet.appendRow(newRow);
}

function getRegistrationsFromSheet(sheetName, spreadsheetUrlOrId) {
  const sheet = resolveTargetSheet(sheetName, spreadsheetUrlOrId);
  if (sheet.getLastRow() <= 1) return [];

  const sysCols = ensureRegistrationColumns(sheet);
  const cols = getColumnMap(sysCols.headers);
  const data = sheet.getRange(2, 1, sheet.getLastRow() - 1, sheet.getLastColumn()).getValues();
  const records = [];

  for (let i = 0; i < data.length; i++) {
    const row = data[i];
    const name = cols.nameIdx !== -1 ? String(row[cols.nameIdx] || "").trim() : "";
    const email = cols.emailIdx !== -1 ? String(row[cols.emailIdx] || "").trim() : "";
    const ticketId = String(row[sysCols.ticketIdIdx] || "").trim();
    if (!name && !email && !ticketId) continue;

    const verifiedRaw = String(row[sysCols.verifiedIdx] || "").trim().toUpperCase();
    const attendanceRaw = String(row[sysCols.attendanceIdx] || "").trim();
    const isVerified =
      verifiedRaw === "TRUE" ||
      verifiedRaw === "YES" ||
      attendanceRaw.toLowerCase() === "yes" ||
      attendanceRaw.toLowerCase() === "attended";

    records.push({
      serialNo: i + 1,
      ticketId: ticketId,
      ticketNumber: ticketId,
      registrationId: ticketId || `ROW-${i + 1}`,
      name: name,
      email: email,
      eventName:
        cols.eventNameIdx !== -1
          ? String(row[cols.eventNameIdx] || "").trim()
          : DEFAULT_WORKSHOP.eventName,
      eventDate:
        cols.eventDateIdx !== -1
          ? String(row[cols.eventDateIdx] || "").trim()
          : DEFAULT_WORKSHOP.date,
      status: sysCols.statusIdx !== -1 ? String(row[sysCols.statusIdx] || "").trim() : "",
      rollNumber: cols.rollIdx !== -1 ? String(row[cols.rollIdx] || "").trim() : "",
      phone: cols.phoneIdx !== -1 ? String(row[cols.phoneIdx] || "").trim() : "",
      department: cols.deptIdx !== -1 ? String(row[cols.deptIdx] || "").trim() : "",
      academicYear: cols.yearIdx !== -1 ? String(row[cols.yearIdx] || "").trim() : "",
      timestamp: cols.timestampIdx !== -1 ? String(row[cols.timestampIdx] || "").trim() : "",
      isVerified: isVerified,
      attendance: isVerified ? "Yes" : "No",
    });
  }

  return records;
}

function verifyTicketInSheet(data) {
  const scannedId = String(data.ticketId || data.ticketNumber || data.registrationId || "").trim();
  if (!scannedId) {
    return { found: false, message: "Ticket ID is required for validation." };
  }

  const sheet = resolveTargetSheet(data.sheetName, data.spreadsheetUrl || data.spreadsheetId);
  if (sheet.getLastRow() <= 1) {
    return { found: false, message: "No registrations found in Registration Logs." };
  }

  const sysCols = ensureRegistrationColumns(sheet);
  const cols = getColumnMap(sysCols.headers);
  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, sheet.getLastColumn()).getValues();

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const rowTicketId = String(row[sysCols.ticketIdIdx] || "").trim();
    const rowEmail = cols.emailIdx !== -1 ? String(row[cols.emailIdx] || "").trim() : "";
    const matchesTicket = rowTicketId && rowTicketId === scannedId;
    const matchesFallbackEmail = !rowTicketId && rowEmail && rowEmail.toLowerCase() === scannedId.toLowerCase();
    if (!matchesTicket && !matchesFallbackEmail) continue;

    const resolvedId = rowTicketId || rowEmail;
    const rowIndex = i + 2;
    const name = cols.nameIdx !== -1 ? String(row[cols.nameIdx] || "").trim() : "";
    const email = rowEmail;
    const eventName =
      cols.eventNameIdx !== -1 ? String(row[cols.eventNameIdx] || "").trim() : DEFAULT_WORKSHOP.eventName;
    const verifiedRaw = String(row[sysCols.verifiedIdx] || "").trim().toUpperCase();
    const alreadyVerified = verifiedRaw === "TRUE" || verifiedRaw === "YES";

    if (alreadyVerified) {
      return {
        found: true,
        alreadyVerified: true,
        ticketNumber: resolvedId,
        registrationId: resolvedId,
        name: name,
        email: email,
        eventName: eventName,
        isVerified: true,
        attendance: "Yes",
        message: "Already Checked In",
      };
    }

    sheet.getRange(rowIndex, sysCols.verifiedIdx + 1).setValue("TRUE");
    sheet.getRange(rowIndex, sysCols.attendanceIdx + 1).setValue("Yes");

    return {
      found: true,
      alreadyVerified: false,
      ticketNumber: resolvedId,
      registrationId: resolvedId,
      name: name,
      email: email,
      eventName: eventName,
      checkedInAt: new Date().toISOString(),
      checkedInByName: String(data.checkedInByName || "GDG Admin").trim(),
      isVerified: true,
      attendance: "Yes",
      message: "Check-in Successful",
    };
  }

  return {
    found: false,
    message: "Registration Not Found for Ticket ID: " + scannedId,
  };
}

function setVerificationInSheet(data) {
  const targetId = String(data.ticketId || data.ticketNumber || data.registrationId || "").trim();
  const verified = Boolean(data.verified);
  if (!targetId) {
    return { found: false, message: "Ticket ID is required." };
  }

  const sheet = resolveTargetSheet(data.sheetName, data.spreadsheetUrl || data.spreadsheetId);
  if (sheet.getLastRow() <= 1) {
    return { found: false, message: "No registrations found in Registration Logs." };
  }

  const sysCols = ensureRegistrationColumns(sheet);
  const cols = getColumnMap(sysCols.headers);
  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, sheet.getLastColumn()).getValues();

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const rowTicketId = String(row[sysCols.ticketIdIdx] || "").trim();
    const rowEmail = cols.emailIdx !== -1 ? String(row[cols.emailIdx] || "").trim() : "";
    const matchesTicket = rowTicketId && rowTicketId === targetId;
    const matchesFallbackEmail = !rowTicketId && rowEmail && rowEmail.toLowerCase() === targetId.toLowerCase();
    if (!matchesTicket && !matchesFallbackEmail) continue;

    const resolvedId = rowTicketId || rowEmail;
    const rowIndex = i + 2;
    sheet.getRange(rowIndex, sysCols.verifiedIdx + 1).setValue(verified ? "TRUE" : "FALSE");
    sheet.getRange(rowIndex, sysCols.attendanceIdx + 1).setValue(verified ? "Yes" : "No");

    return {
      found: true,
      ticketNumber: resolvedId,
      registrationId: resolvedId,
      isVerified: verified,
      attendance: verified ? "Yes" : "No",
      message: verified
        ? "Marked as Verified and Attended."
        : "Marked as Not Verified and Not Attended.",
    };
  }

  return { found: false, message: "Ticket ID not found: " + targetId };
}

function escapeHtml(val) {
  return String(val === null || val === undefined ? "" : val)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function fetchQrBlobSafe(qrData) {
  const urls = [
    "https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=8&data=" +
      encodeURIComponent(qrData),
    "https://quickchart.io/qr?size=240&margin=2&text=" +
      encodeURIComponent(qrData),
  ];

  for (let i = 0; i < urls.length; i++) {
    try {
      const res = UrlFetchApp.fetch(urls[i], { muteHttpExceptions: true });
      if (res.getResponseCode() === 200) {
        const blob = res.getBlob();
        blob.setName("qrcode.png");
        return blob;
      }
    } catch (err) {
      Logger.log("QR fetch failed: " + err.toString());
    }
  }
  return null;
}

function sendTickets(mail, name, date, eventName, userId, venue, time) {
  const qrData = String(userId || mail);
  const qrBlob = fetchQrBlobSafe(qrData);

  const safeName = escapeHtml(name);
  const safeEvent = escapeHtml(eventName || DEFAULT_WORKSHOP.eventName);
  const safeDate = escapeHtml(date || DEFAULT_WORKSHOP.date);
  const safeTime = escapeHtml(time || DEFAULT_WORKSHOP.time);
  const safeVenue = escapeHtml(venue || DEFAULT_WORKSHOP.venue);
  const safeUserId = escapeHtml(qrData);

  const qrBlockHtml = qrBlob
    ? `<img src="cid:qrcode" width="156" height="156" style="display:block; width:156px; height:156px; border:0; margin:0 auto;" alt="Entry QR Code" />`
    : `<div style="width:156px; height:156px; line-height:156px; text-align:center; font-size:12px; font-weight:700; color:#5F6368; font-family:monospace;">${safeUserId}</div>`;

  const htmlBody = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeEvent} — Entry Pass</title>
  <style>
    @media only screen and (max-width: 540px) {
      .wrap { padding: 16px 8px !important; }
      .pad-main { padding: 22px 18px !important; }
      .stack-col { display: block !important; width: 100% !important; padding-right: 0 !important; padding-bottom: 12px !important; }
    }
  </style>
</head>
<body style="margin:0; padding:0; background-color:#F1F3F4; font-family:-apple-system, BlinkMacSystemFont, 'Google Sans', Roboto, 'Segoe UI', Arial, sans-serif; color:#202124;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#F1F3F4;">
    <tr>
      <td align="center" class="wrap" style="padding:28px 14px;">

        <!-- MAIN TICKET CARD -->
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px; background-color:#FFFFFF; border-radius:20px; border:1px solid #E0E3E7; overflow:hidden; box-shadow:0 6px 24px rgba(32,33,36,0.08);">

          <!-- Top 4-Color Google Accent Bar -->
          <tr>
            <td style="padding:0; font-size:0; line-height:0;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td width="25%" height="5" style="background-color:#4285F4;"></td>
                  <td width="25%" height="5" style="background-color:#EA4335;"></td>
                  <td width="25%" height="5" style="background-color:#FBBC05;"></td>
                  <td width="25%" height="5" style="background-color:#34A853;"></td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Header & Branding -->
          <tr>
            <td class="pad-main" style="padding:26px 28px 18px 28px; border-bottom:1px solid #F1F3F4;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td style="vertical-align:middle;">
                    <div style="font-size:17px; font-weight:700; letter-spacing:-0.2px; line-height:1.2;">
                      <span style="color:#4285F4;">G</span><span style="color:#EA4335;">D</span><span style="color:#FBBC05;">G</span>
                      <span style="color:#202124;"> on Campus</span>
                    </div>
                    <div style="font-size:11px; font-weight:600; color:#5F6368; margin-top:3px; letter-spacing:0.3px;">
                      Vishnu Institute of Technology, Bhimavaram
                    </div>
                  </td>
                  <td align="right" style="vertical-align:middle;">
                    <span style="display:inline-block; background-color:#E8F0FE; color:#1A73E8; border:1px solid #D2E3FC; border-radius:999px; padding:5px 12px; font-size:10px; font-weight:700; text-transform:uppercase; letter-spacing:0.8px; white-space:nowrap;">
                      Entry Pass
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Event Title & Attendee -->
          <tr>
            <td class="pad-main" style="padding:22px 28px 18px 28px;">
              <div style="font-size:11px; font-weight:700; color:#137333; text-transform:uppercase; letter-spacing:1.2px; margin-bottom:6px;">
                Offline Technical Workshop
              </div>
              <h1 style="margin:0 0 18px 0; font-size:26px; font-weight:800; color:#1A73E8; letter-spacing:-0.4px; line-height:1.2;">
                ${safeEvent}
              </h1>

              <!-- Attendee Highlight Box -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#F8F9FA; border:1px solid #E8EAED; border-radius:12px;">
                <tr>
                  <td style="padding:14px 16px;">
                    <div style="font-size:10px; font-weight:700; color:#5F6368; text-transform:uppercase; letter-spacing:1px; margin-bottom:4px;">
                      Attendee Name
                    </div>
                    <div style="font-size:18px; font-weight:700; color:#202124; line-height:1.3;">
                      ${safeName}
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Structured Date, Time & Venue Grid -->
          <tr>
            <td class="pad-main" style="padding:0 28px 22px 28px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td class="stack-col" width="48%" style="vertical-align:top; padding-right:8px;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#E6F4EA; border:1px solid #CEEAD6; border-radius:12px;">
                      <tr>
                        <td style="padding:12px 14px;">
                          <div style="font-size:10px; font-weight:700; color:#137333; text-transform:uppercase; letter-spacing:0.9px; margin-bottom:3px;">
                            Date
                          </div>
                          <div style="font-size:14px; font-weight:700; color:#0D652D;">
                            ${safeDate}
                          </div>
                        </td>
                      </tr>
                    </table>
                  </td>
                  <td class="stack-col" width="52%" style="vertical-align:top;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#E8F0FE; border:1px solid #D2E3FC; border-radius:12px;">
                      <tr>
                        <td style="padding:12px 14px;">
                          <div style="font-size:10px; font-weight:700; color:#1967D2; text-transform:uppercase; letter-spacing:0.9px; margin-bottom:3px;">
                            Time
                          </div>
                          <div style="font-size:14px; font-weight:700; color:#174EA6;">
                            ${safeTime}
                          </div>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>

              <!-- Full-Width Venue Row -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:10px; background-color:#FEF7E0; border:1px solid #FEEFC3; border-radius:12px;">
                <tr>
                  <td style="padding:12px 14px;">
                    <div style="font-size:10px; font-weight:700; color:#B06000; text-transform:uppercase; letter-spacing:0.9px; margin-bottom:3px;">
                      Venue
                    </div>
                    <div style="font-size:14px; font-weight:700; color:#7A4100; line-height:1.45;">
                      ${safeVenue}
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Perforated Tear Divider -->
          <tr>
            <td style="padding:0 20px;">
              <div style="border-top:2px dashed #DADCE0; height:1px; line-height:1px; font-size:1px;">&nbsp;</div>
            </td>
          </tr>

          <!-- QR Pass Stub -->
          <tr>
            <td class="pad-main" style="padding:24px 28px; background-color:#FAFBFF; text-align:center;">
              <div style="font-size:11px; font-weight:800; color:#1A73E8; text-transform:uppercase; letter-spacing:1.4px; margin-bottom:14px;">
                Scan at Registration Desk
              </div>

              <!-- Crisp White QR Frame (Dark-Mode Safe) -->
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:0 auto; background-color:#FFFFFF; border:2px solid #D2E3FC; border-radius:16px; box-shadow:0 4px 14px rgba(26,115,232,0.10);">
                <tr>
                  <td style="padding:14px; background-color:#FFFFFF; border-radius:14px;">
                    ${qrBlockHtml}
                  </td>
                </tr>
              </table>

              <div style="margin-top:14px;">
                <span style="display:inline-block; background-color:#F1F3F4; border:1px solid #DADCE0; border-radius:8px; padding:5px 12px; font-family:ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size:11px; font-weight:700; color:#3C4043;">
                  PASS ID: ${safeUserId}
                </span>
              </div>
              <p style="margin:10px 0 0 0; font-size:12px; color:#5F6368; line-height:1.5;">
                Show this QR pass at the entrance to verify check-in and eligibility for your workshop certificate.
              </p>
            </td>
          </tr>

          <!-- Unified Workshop Guidelines Card -->
          <tr>
            <td class="pad-main" style="padding:20px 28px 24px 28px; border-top:1px solid #E8EAED;">
              <div style="font-size:11px; font-weight:800; color:#202124; text-transform:uppercase; letter-spacing:1px; margin-bottom:12px;">
                Workshop Guidelines
              </div>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="font-size:13px; color:#3C4043; line-height:1.55;">
                <tr>
                  <td width="18" style="vertical-align:top; padding:3px 0; color:#1A73E8; font-weight:700;">&bull;</td>
                  <td style="padding:3px 0;"><strong>Check-In Mandatory:</strong> Scan this QR pass at the venue desk to record your attendance for your certificate.</td>
                </tr>
                <tr>
                  <td width="18" style="vertical-align:top; padding:3px 0; color:#34A853; font-weight:700;">&bull;</td>
                  <td style="padding:3px 0;"><strong>Arrive Early:</strong> Doors open at 08:45 AM. Please bring your college ID card and laptop for hands-on sessions.</td>
                </tr>
                <tr>
                  <td width="18" style="vertical-align:top; padding:3px 0; color:#FBBC05; font-weight:700;">&bull;</td>
                  <td style="padding:3px 0;"><strong>Session Focus:</strong> ${escapeHtml(DEFAULT_WORKSHOP.highlights)}</td>
                </tr>
                <tr>
                  <td width="18" style="vertical-align:top; padding:3px 0; color:#EA4335; font-weight:700;">&bull;</td>
                  <td style="padding:3px 0;"><strong>One-Time Pass:</strong> Entry is strictly with this pass; it is non-transferable and valid for a single check-in.</td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding:18px 28px 24px 28px; background-color:#F8F9FA; border-top:1px solid #E8EAED; text-align:center;">
              <a href="https://www.gdgvitb.in/events" style="display:inline-block; background-color:#1A73E8; color:#FFFFFF; text-decoration:none; font-size:13px; font-weight:700; padding:10px 24px; border-radius:999px;">
                Explore More Events
              </a>
              <p style="margin:14px 0 0 0; font-size:12px; color:#5F6368;">
                <a href="https://www.gdgvitb.in" style="color:#1A73E8; font-weight:600; text-decoration:none;">gdgvitb.in</a>
                &nbsp;&middot;&nbsp; Google Developer Groups on Campus VITB
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const mailOptions = {
    name: "GDG on Campus VITB",
    htmlBody: htmlBody,
  };
  if (qrBlob) {
    mailOptions.inlineImages = { qrcode: qrBlob };
  }

  GmailApp.sendEmail(
    mail,
    `${eventName || DEFAULT_WORKSHOP.eventName} — Your Official Entry Pass (${safeDate})`,
    `Hello ${name}, your entry pass for ${eventName || DEFAULT_WORKSHOP.eventName} on ${safeDate} (${safeTime}) at ${venue || DEFAULT_WORKSHOP.venue}. Pass ID: ${qrData}.`,
    mailOptions,
  );
}

function sendTicketsFromSheet(
  sheetName,
  eventName = DEFAULT_WORKSHOP.eventName,
  eventDate = DEFAULT_WORKSHOP.date,
  venue = DEFAULT_WORKSHOP.venue,
  time = DEFAULT_WORKSHOP.time,
  spreadsheetUrlOrId = "",
) {
  const sheet = resolveTargetSheet(sheetName, spreadsheetUrlOrId);
  const sysCols = ensureRegistrationColumns(sheet);
  const cols = getColumnMap(sysCols.headers);

  if (cols.nameIdx === -1 || cols.emailIdx === -1) {
    throw new Error("Required columns not found (Name, Email)");
  }

  const data = sheet.getDataRange().getValues();
  let successCount = 0;
  let errorCount = 0;

  for (let i = 1; i < data.length; i++) {
    try {
      const row = data[i];
      const rowIndex = i + 1;
      const name = String(row[cols.nameIdx] || "").trim();
      const email = String(row[cols.emailIdx] || "").trim();
      const finalEventName =
        cols.eventNameIdx !== -1 && row[cols.eventNameIdx]
          ? String(row[cols.eventNameIdx]).trim()
          : eventName;
      const finalEventDate =
        cols.eventDateIdx !== -1 && row[cols.eventDateIdx]
          ? String(row[cols.eventDateIdx]).trim()
          : eventDate || DEFAULT_WORKSHOP.date;

      if (!name || !email || !finalEventName) {
        continue;
      }

      let ticketId = String(row[sysCols.ticketIdIdx] || "").trim();
      if (!ticketId) {
        ticketId = generateTicketId(finalEventName, email, rowIndex);
        sheet.getRange(rowIndex, sysCols.ticketIdIdx + 1).setValue(ticketId);
      }

      sendTickets(email, name, finalEventDate, finalEventName, ticketId, venue, time);
      if (sysCols.statusIdx !== -1) {
        sheet.getRange(rowIndex, sysCols.statusIdx + 1).setValue("Ticket Sent ✅");
      }
      successCount++;
    } catch (err) {
      errorCount++;
    }
  }

  return { success: successCount, failed: errorCount };
}

function testSendTicketsFromSheet(
  eventName = DEFAULT_WORKSHOP.eventName,
  eventDate = DEFAULT_WORKSHOP.date,
  venue = DEFAULT_WORKSHOP.venue,
  time = DEFAULT_WORKSHOP.time,
) {
  return sendTicketsFromSheet(TEST_SHEET_NAME, eventName, eventDate, venue, time);
}

function testSendTicket() {
  const mail = "24pa1a5723@vishnu.edu.in";
  const name = "HANUMANTHU ADISESHU";
  const date = DEFAULT_WORKSHOP.date;
  const time = DEFAULT_WORKSHOP.time;
  const eventName = DEFAULT_WORKSHOP.eventName;
  const venue = DEFAULT_WORKSHOP.venue;
  const ticketId = "TEST-CLOUD-WORKSHOP-001";

  sendTickets(mail, name, date, eventName, ticketId, venue, time);
  saveTicketIdToRegistrationLogs(REGISTRATION_SHEET_NAME, SHEET_ID, {
    name,
    mail,
    eventName,
    date,
    ticketId,
    status: "Ticket Sent ✅",
  });
}
