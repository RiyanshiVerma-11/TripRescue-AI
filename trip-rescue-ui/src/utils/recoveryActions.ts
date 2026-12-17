import type { RoutePreview } from "../data/routes";
import type { RecoveryBundle } from "../graft/client";

export interface RecoveryPassData {
  passengerName: string;
  originCode: string;
  originCity: string;
  destCode: string;
  destCity: string;
  originalFlight: string;
  originalAirline: string;
  originalPnr: string;
  disruptionStatus: string;
  disruptionReason: string;
  scheduledWindow: string;
  rebookedFlight?: string;
  rebookedAirline?: string;
  newPnr?: string;
  seatNumber?: string;
  rebookDeparture?: string;
  rebookArrival?: string;
  fareDiffLabel?: string;
  hotelName?: string;
  hotelBookingId?: string;
  previousCheckin?: string;
  updatedCheckin?: string;
  hotelConfirmationCode?: string;
  claimId?: string;
  claimAmountLabel?: string;
  claimType?: string;
  claimPayoutMethod?: string;
  claimSettlement?: string;
  cabBookingId?: string;
  cabPickupTime?: string;
  cabPickupPoint?: string;
  conflictSummary?: string;
}

export function formatTimeShort(isoOrClock: string): string {
  const match = isoOrClock.match(/T(\d{2}:\d{2})/);
  return match ? match[1] : isoOrClock;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Convert a live RecoveryBundle from RecoveryApp into normalized pass data. */
export function recoveryBundleToPassData(
  bundle: RecoveryBundle
): RecoveryPassData {
  const fs = bundle.flightStatus;
  const alt = bundle.alternateFlight;
  const htl = bundle.hotelCheckin;
  const cab = bundle.cabReschedule;
  const conf = bundle.downstreamConflicts;
  const clm = bundle.delayClaim;

  const schedDep = fs ? formatTimeShort(fs.scheduled_departure) : "";
  const schedArr = fs ? formatTimeShort(fs.scheduled_arrival) : "";
  const scheduledWindow =
    schedDep && schedArr ? `${schedDep} - ${schedArr} IST` : "";

  const delayNote =
    fs && fs.delay_minutes > 0 ? `${fs.status} (${fs.delay_minutes}m)` : fs?.status ?? "";

  const fareDiffLabel = alt?.booked_flight_number
    ? alt.fare_difference_inr === 0
      ? "INR 0 (No extra charge)"
      : `+INR ${alt.fare_difference_inr.toLocaleString("en-IN")}`
    : undefined;

  return {
    passengerName: fs?.passenger_name || "Traveller",
    originCode: fs?.origin_code || "",
    originCity: fs?.origin_city || "",
    destCode: fs?.destination_code || "",
    destCity: fs?.destination_city || "",
    originalFlight: fs?.flight_number || "",
    originalAirline: fs?.airline || "",
    originalPnr: fs?.pnr || "",
    disruptionStatus: delayNote,
    disruptionReason: fs?.reason || "",
    scheduledWindow,
    rebookedFlight: alt?.booked_flight_number || undefined,
    rebookedAirline: alt?.booked_airline || undefined,
    newPnr: alt?.new_pnr || undefined,
    seatNumber: alt?.seat_number || undefined,
    rebookDeparture: alt?.booked_flight_number
      ? formatTimeShort(alt.departure_time)
      : undefined,
    rebookArrival: alt?.booked_flight_number
      ? formatTimeShort(alt.arrival_time)
      : undefined,
    fareDiffLabel,
    hotelName: htl?.hotel_name || fs?.hotel_name || undefined,
    hotelBookingId: htl?.hotel_booking_id || fs?.hotel_booking_id || undefined,
    previousCheckin: htl
      ? formatTimeShort(htl.previous_checkin)
      : fs?.original_checkin
        ? formatTimeShort(fs.original_checkin)
        : undefined,
    updatedCheckin: htl ? formatTimeShort(htl.updated_checkin) : undefined,
    hotelConfirmationCode: htl?.confirmation_code || undefined,
    claimId: clm?.claim_id || undefined,
    claimAmountLabel: clm
      ? `INR ${clm.eligible_amount_inr.toLocaleString("en-IN")}`
      : undefined,
    claimType: clm?.claim_type || undefined,
    claimPayoutMethod: clm?.payout_method || undefined,
    claimSettlement: clm?.estimated_settlement || undefined,
    cabBookingId: cab?.cab_booking_id || undefined,
    cabPickupTime: cab ? formatTimeShort(cab.pickup_time) : undefined,
    cabPickupPoint: cab?.pickup_point || undefined,
    conflictSummary:
      conf && conf.conflict_count > 0
        ? `${conf.conflict_count} alert(s): ${conf.conflicts
            .filter((c) => c.severity !== "ok")
            .map((c) => c.title)
            .join("; ")}`
        : undefined,
  };
}

/** Convert a Landing Page RoutePreview + selected option into normalized pass data. */
export function routePreviewToPassData(
  route: RoutePreview,
  altIndex: number
): RecoveryPassData {
  const chosenAlt =
    route.alternateOptions[altIndex] ?? route.alternateOptions[0];

  return {
    passengerName: "Riyanshi Sharma",
    originCode: route.originCode,
    originCity: route.originCity,
    destCode: route.destCode,
    destCity: route.destCity,
    originalFlight: route.flightNumber,
    originalAirline: route.airline,
    originalPnr: route.pnr,
    disruptionStatus: route.statusLabel,
    disruptionReason: route.disruptionReason,
    scheduledWindow: route.scheduledWindow,
    rebookedFlight: chosenAlt.flightNumber,
    rebookedAirline: chosenAlt.airline,
    newPnr: route.rebookPnr,
    seatNumber: "12A (Window)",
    rebookDeparture: chosenAlt.departure,
    rebookArrival: chosenAlt.arrival,
    fareDiffLabel: chosenAlt.fareDiffLabel,
    hotelName: route.hotelName,
    hotelBookingId: route.hotelBookingId,
    previousCheckin: route.originalCheckin,
    updatedCheckin: chosenAlt.hotelCheckinTime,
    hotelConfirmationCode: route.hotelCode,
    claimId: route.claimId,
    claimAmountLabel: route.claimAmount,
    claimType: route.claimType,
    claimPayoutMethod: "Original UPI / Card + Meal Voucher INR 500",
    claimSettlement: "3-5 business days",
  };
}

/** Plain-text itinerary summary for clipboard copy. */
export function formatRecoverySummaryText(data: RecoveryPassData): string {
  const lines = ["TripRescue AI - Recovery Summary"];
  if (data.originalFlight) {
    lines.push(
      `Flight: ${data.originalAirline} ${data.originalFlight} (${data.originCode} -> ${data.destCode}, PNR ${data.originalPnr}) [${data.disruptionStatus}]`
    );
  }
  if (data.rebookedFlight) {
    lines.push(
      `Rebooked Flight: ${data.rebookedAirline ?? ""} ${data.rebookedFlight} | PNR ${data.newPnr ?? ""} | Dep ${data.rebookDeparture ?? ""} -> Arr ${data.rebookArrival ?? ""}${data.seatNumber ? ` | Seat ${data.seatNumber}` : ""}${data.fareDiffLabel ? ` | ${data.fareDiffLabel}` : ""}`.trim()
    );
  }
  if (data.hotelName && data.updatedCheckin) {
    lines.push(
      `Hotel Late Check-in: ${data.hotelName} (${data.hotelBookingId ?? ""}) | Updated ${data.updatedCheckin} | Code ${data.hotelConfirmationCode ?? ""} (Fee Waived)`
    );
  }
  if (data.cabBookingId && data.cabPickupTime) {
    lines.push(
      `Airport Cab: ${data.cabBookingId} | Pickup ${data.cabPickupTime} (${data.cabPickupPoint ?? "Airport"})`
    );
  }
  if (data.conflictSummary) {
    lines.push(`Schedule Alert: ${data.conflictSummary}`);
  }
  if (data.claimId) {
    lines.push(
      `DGCA Claim: ${data.claimId} | ${data.claimAmountLabel ?? ""}${data.claimPayoutMethod ? ` | ${data.claimPayoutMethod}` : ""}${data.claimSettlement ? ` | ${data.claimSettlement}` : ""}`
    );
  }
  return lines.join("\n");
}

/** Build a pre-filled wa.me link for family or an airport pickup driver. */
export function buildWhatsAppShareUrl(data: RecoveryPassData): string {
  const lines: string[] = [
    `Flight Update (${data.originCode} -> ${data.destCode}) - ${data.passengerName}`,
    `Original flight ${data.originalAirline} ${data.originalFlight} (PNR ${data.originalPnr}) is ${data.disruptionStatus}.`,
  ];

  if (data.rebookedFlight) {
    lines.push(
      `New Flight: ${data.rebookedAirline ?? ""} ${data.rebookedFlight}`.trim()
    );
    lines.push(
      `New PNR: ${data.newPnr ?? "-"}${data.seatNumber ? ` | Seat: ${data.seatNumber}` : ""}`
    );
    lines.push(
      `Timing: Departs ${data.rebookDeparture ?? "-"} | Lands ${data.rebookArrival ?? "-"} IST`
    );
  }

  if (data.hotelName && data.updatedCheckin) {
    lines.push(
      `Hotel Check-in: ${data.hotelName} shifted to ${data.updatedCheckin} IST (Ref ${data.hotelConfirmationCode ?? "Confirmed"}, fee waived)`
    );
  }

  if (data.cabBookingId && data.cabPickupTime) {
    lines.push(
      `Airport Cab (${data.cabBookingId}): Pickup shifted to ${data.cabPickupTime} IST at ${data.cabPickupPoint ?? "Arrival Bay"}`
    );
  }

  if (data.claimId) {
    lines.push(
      `DGCA Claim: ${data.claimId} (${data.claimAmountLabel ?? ""})`
    );
  }

  return `https://wa.me/?text=${encodeURIComponent(lines.join("\n"))}`;
}

/** Build a pre-filled mailto: link for the hotel front desk late-arrival notice. */
export function buildHotelMailtoUrl(data: RecoveryPassData): string {
  const bookingId = data.hotelBookingId || "Reservation";
  const waiverCode = data.hotelConfirmationCode || "Late Arrival";
  const subject = `Late Arrival Notice - Booking ${bookingId} (Ref ${waiverCode}) | ${data.passengerName}`;

  const flightLine = data.rebookedFlight
    ? `${data.rebookedAirline ?? ""} ${data.rebookedFlight} (New PNR ${data.newPnr ?? "-"}, landing ${data.rebookArrival ?? "-"} IST)`.trim()
    : `Delayed schedule (original landing ${data.scheduledWindow || "pending"})`;

  const bodyLines = [
    `Hello Front Desk Team${data.hotelName ? ` (${data.hotelName})` : ""},`,
    "",
    `My incoming flight ${data.originalAirline} ${data.originalFlight} (${data.originCode} -> ${data.destCode}) was disrupted (${data.disruptionStatus}). Please hold my reservation for late check-in under the approved waiver reference.`,
    "",
    `- Guest Name: ${data.passengerName}`,
    `- Hotel Booking ID: ${bookingId}`,
    `- Late Check-in Waiver Reference: ${waiverCode}`,
    `- Updated Flight Arrival: ${flightLine}`,
    ...(data.previousCheckin
      ? [`- Previous Check-in Time: ${data.previousCheckin} IST`]
      : []),
    ...(data.updatedCheckin
      ? [
          `- Updated Hotel ETA (+45 min airport transfer): ${data.updatedCheckin} IST`,
        ]
      : []),
    "",
    `Thank you for keeping my room held with late check-in fee waived.`,
    "",
    `Regards,`,
    `${data.passengerName}`,
  ];

  const encodedSubject = encodeURIComponent(subject);
  const encodedBody = encodeURIComponent(bodyLines.join("\r\n"));
  return `mailto:?subject=${encodedSubject}&body=${encodedBody}`;
}

/** Generate a clean, printable boarding-style Rescue Pass & DGCA Claim HTML document. */
export function buildRecoveryPassHtml(data: RecoveryPassData): string {
  const generatedAt = new Date().toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  });

  const pnrSummary = data.newPnr
    ? `${data.originalPnr} / ${data.newPnr}`
    : data.originalPnr || "-";

  const rebookTitle = data.rebookedFlight
    ? `${data.rebookedFlight}${data.rebookedAirline ? ` (${data.rebookedAirline})` : ""}`
    : "Pending selection";
  const rebookMeta = data.rebookedFlight
    ? `Departs ${data.rebookDeparture ?? "-"} · Arrives ${data.rebookArrival ?? "-"} IST<br/>${
        data.seatNumber ? `Seat: ${escapeHtml(data.seatNumber)} · ` : ""
      }${escapeHtml(data.fareDiffLabel ?? "")}`
    : "Alternate flight not confirmed yet.";

  const hotelTitle = data.hotelName || "Linked hotel check-in";
  const hotelMeta = data.updatedCheckin
    ? `Booking: ${escapeHtml(data.hotelBookingId ?? "-")}<br/>Check-in shifted ${escapeHtml(
        data.previousCheckin ?? "-"
      )} &rarr; ${escapeHtml(data.updatedCheckin)} IST (Waiver ${escapeHtml(
        data.hotelConfirmationCode ?? "-"
      )})`
    : data.hotelBookingId
      ? `Booking: ${escapeHtml(data.hotelBookingId)}<br/>Current check-in: ${escapeHtml(
          data.previousCheckin ?? "-"
        )} IST`
      : "No hotel shift recorded yet.";

  const claimTitle = data.claimAmountLabel || "Not filed yet";
  const claimMeta = data.claimId
    ? `Claim ID: ${escapeHtml(data.claimId)}<br/>${escapeHtml(
        data.claimType ?? "DGCA CAR Section 3, Series M, Part IV"
      )}${
        data.claimSettlement
          ? ` · Est. ${escapeHtml(data.claimSettlement)}`
          : ""
      }`
    : "DGCA claim will be filed once rebooking is confirmed.";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>TripRescue Pass - ${escapeHtml(data.originalPnr || data.originalFlight)}</title>
  <style>
    @page { size: A4; margin: 14mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 28px 20px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: #f3f6fb;
      color: #0f172a;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .pass {
      max-width: 740px;
      margin: 0 auto;
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-radius: 16px;
      overflow: hidden;
      box-shadow: 0 18px 40px rgba(15, 23, 42, 0.08);
    }
    .header {
      background: #0b1220;
      color: #f8fafc;
      padding: 22px 28px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 16px;
    }
    .brand {
      font-size: 12px;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: #93c5fd;
      font-weight: 700;
    }
    .title {
      font-size: 21px;
      font-weight: 700;
      margin: 4px 0 2px;
    }
    .passenger {
      font-size: 13px;
      color: #cbd5e1;
    }
    .pnr-box {
      text-align: right;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    }
    .pnr-label {
      font-size: 11px;
      color: #94a3b8;
      text-transform: uppercase;
    }
    .pnr-val {
      font-size: 17px;
      font-weight: 700;
      color: #6ee7b7;
      margin-top: 2px;
    }
    .section {
      padding: 20px 28px;
      border-top: 1px solid #e2e8f0;
    }
    .corridor {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      margin-bottom: 14px;
    }
    .iata {
      font-size: 28px;
      font-weight: 800;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    }
    .city {
      font-size: 13px;
      color: #475569;
    }
    .status {
      padding: 6px 12px;
      border-radius: 999px;
      background: #fff1f2;
      color: #be123c;
      border: 1px solid #fecdd3;
      font-size: 12px;
      font-weight: 700;
      text-align: center;
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 14px;
    }
    .card {
      padding: 14px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
    }
    .k {
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: #64748b;
      font-weight: 700;
      margin-bottom: 6px;
    }
    .v {
      font-size: 15px;
      font-weight: 700;
      color: #0f172a;
      margin-bottom: 5px;
    }
    .s {
      font-size: 12px;
      color: #475569;
      line-height: 1.5;
    }
    .footer {
      padding: 16px 28px;
      background: #f8fafc;
      border-top: 1px dashed #cbd5e1;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      font-size: 12px;
      color: #64748b;
    }
    .print-btn {
      padding: 8px 14px;
      border-radius: 8px;
      border: 1px solid #1d4ed8;
      background: #1d4ed8;
      color: #ffffff;
      font-weight: 600;
      cursor: pointer;
    }
    @media (max-width: 640px) {
      .grid { grid-template-columns: 1fr; }
      .header { flex-direction: column; align-items: flex-start; }
      .pnr-box { text-align: left; }
    }
    @media print {
      body { background: #ffffff; padding: 0; }
      .pass { box-shadow: none; border: 1px solid #94a3b8; }
      .print-btn { display: none; }
    }
  </style>
</head>
<body>
  <div class="pass">
    <div class="header">
      <div>
        <div class="brand">TripRescue AI &middot; Travel Recovery Pass</div>
        <div class="title">${escapeHtml(data.originCity || data.originCode)} to ${escapeHtml(data.destCity || data.destCode)}</div>
        <div class="passenger">Passenger: ${escapeHtml(data.passengerName)}</div>
      </div>
      <div class="pnr-box">
        <div class="pnr-label">${data.newPnr ? "Original PNR / New PNR" : "Booking PNR"}</div>
        <div class="pnr-val">${escapeHtml(pnrSummary)}</div>
      </div>
    </div>

    <div class="section">
      <div class="corridor">
        <div>
          <div class="iata">${escapeHtml(data.originCode)}</div>
          <div class="city">${escapeHtml(data.originCity)}</div>
        </div>
        <div class="status">${escapeHtml(data.originalFlight)} &middot; ${escapeHtml(data.disruptionStatus)}</div>
        <div style="text-align:right;">
          <div class="iata">${escapeHtml(data.destCode)}</div>
          <div class="city">${escapeHtml(data.destCity)}</div>
        </div>
      </div>
      <div class="s"><strong>Disruption Reason:</strong> ${escapeHtml(data.disruptionReason)}${
        data.scheduledWindow
          ? ` (Original window: ${escapeHtml(data.scheduledWindow)})`
          : ""
      }${
        data.cabBookingId && data.cabPickupTime
          ? `<br/><strong>Airport Cab Sync:</strong> ${escapeHtml(data.cabBookingId)} &mdash; Pickup ${escapeHtml(data.cabPickupTime)} IST (${escapeHtml(data.cabPickupPoint ?? "")})`
          : ""
      }${
        data.conflictSummary
          ? `<br/><strong>Schedule Notice:</strong> ${escapeHtml(data.conflictSummary)}`
          : ""
      }</div>
    </div>

    <div class="section">
      <div class="grid">
        <div class="card">
          <div class="k">Rebooked Flight</div>
          <div class="v">${escapeHtml(rebookTitle)}</div>
          <div class="s">${rebookMeta}</div>
        </div>
        <div class="card">
          <div class="k">Hotel Check-in</div>
          <div class="v">${escapeHtml(hotelTitle)}</div>
          <div class="s">${hotelMeta}</div>
        </div>
        <div class="card">
          <div class="k">DGCA Claim Summary</div>
          <div class="v">${escapeHtml(claimTitle)}</div>
          <div class="s">${claimMeta}</div>
        </div>
      </div>
    </div>

    <div class="footer">
      <span>Generated by TripRescue AI on ${escapeHtml(generatedAt)}</span>
      <button class="print-btn" onclick="window.print()">Print / Save PDF</button>
    </div>
  </div>
</body>
</html>`;
}

/** Trigger an HTML file download of the Rescue Pass (used on landing or fallback). */
export function downloadRecoveryPassHtml(data: RecoveryPassData): void {
  const html = buildRecoveryPassHtml(data);
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `TripRescue-Pass-${data.originalPnr || data.originalFlight || "Summary"}.html`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Open the native browser Print / Save as PDF dialog for a clean 1-page
 * Rescue Pass using a hidden iframe (avoids popup blockers). Falls back to
 * downloading the standalone HTML pass if printing is unavailable.
 */
export function saveRescuePassPdf(data: RecoveryPassData): void {
  if (typeof document === "undefined") return;

  const html = buildRecoveryPassHtml(data);
  try {
    const iframe = document.createElement("iframe");
    iframe.setAttribute("aria-hidden", "true");
    iframe.style.position = "fixed";
    iframe.style.right = "0";
    iframe.style.bottom = "0";
    iframe.style.width = "0";
    iframe.style.height = "0";
    iframe.style.border = "0";

    const cleanup = () => {
      window.setTimeout(() => {
        if (iframe.parentNode) {
          iframe.parentNode.removeChild(iframe);
        }
      }, 1500);
    };

    iframe.onload = () => {
      try {
        const win = iframe.contentWindow;
        if (!win) {
          cleanup();
          downloadRecoveryPassHtml(data);
          return;
        }
        win.addEventListener("afterprint", cleanup, { once: true });
        win.focus();
        win.print();
        // Fallback cleanup in case afterprint doesn't fire in some browsers.
        window.setTimeout(cleanup, 60000);
      } catch {
        cleanup();
        downloadRecoveryPassHtml(data);
      }
    };

    document.body.appendChild(iframe);
    iframe.srcdoc = html;
  } catch {
    downloadRecoveryPassHtml(data);
  }
}
