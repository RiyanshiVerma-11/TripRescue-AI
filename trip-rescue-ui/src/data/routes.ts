export interface AlternateOptionPreview {
  flightNumber: string;
  airline: string;
  departure: string;
  arrival: string;
  duration: string;
  fareDiffLabel: string;
  fareDiffInr: number;
  hotelCheckinTime: string;
  cabin: string;
}

export interface RoutePreview {
  id: string;
  pnr: string;
  originCode: string;
  originCity: string;
  destCode: string;
  destCity: string;
  flightNumber: string;
  airline: string;
  scheduledWindow: string;
  statusLabel: string;
  disruptionReason: string;
  isCancelled: boolean;
  requiresHitlApproval?: boolean;
  hitlPrompt?: string;
  rebookFlight: string;
  rebookAirline: string;
  rebookDeparture: string;
  rebookArrival: string;
  rebookPnr: string;
  rebookTime: string;
  hotelName: string;
  hotelBookingId: string;
  originalCheckin: string;
  hotelShift: string;
  hotelCode: string;
  claimAmount: string;
  claimId: string;
  claimType: string;
  prompt: string;
  assistantPreview: string;
  alternateOptions: AlternateOptionPreview[];
}

export const CUSTOM_CITY_OPTIONS = [
  { code: "DEL", city: "New Delhi" },
  { code: "BOM", city: "Mumbai" },
  { code: "BLR", city: "Bengaluru" },
  { code: "MAA", city: "Chennai" },
  { code: "PNQ", city: "Pune" },
  { code: "HYD", city: "Hyderabad" },
  { code: "CCU", city: "Kolkata" },
  { code: "GOI", city: "Goa" },
  { code: "AMD", city: "Ahmedabad" },
  { code: "JAI", city: "Jaipur" },
  { code: "COK", city: "Kochi" },
];

export const ROUTE_PREVIEWS: RoutePreview[] = [
  {
    id: "del-blr",
    pnr: "DEL882",
    originCode: "DEL",
    originCity: "New Delhi",
    destCode: "BLR",
    destCity: "Bengaluru",
    flightNumber: "AI-505",
    airline: "Air India",
    scheduledWindow: "18:30 – 21:15 IST",
    statusLabel: "CANCELLED",
    disruptionReason: "Operational crew rotation shortage at DEL Terminal 3",
    isCancelled: true,
    rebookFlight: "AI-807 · 20:45",
    rebookAirline: "Air India",
    rebookDeparture: "20:45",
    rebookArrival: "23:30",
    rebookPnr: "TRDEL807",
    rebookTime: "Seat 12A · INR 0 diff",
    hotelName: "The Chancery Pavilion, Bengaluru",
    hotelBookingId: "HTL-BLR-4920",
    originalCheckin: "22:00",
    hotelShift: "Check-in 00:15 (Fee waived)",
    hotelCode: "LCI-4920",
    claimAmount: "INR 6,850",
    claimId: "CLM-TR-8841",
    claimType: "DGCA Cancellation Compensation",
    prompt: "Meri Delhi se Bangalore wali flight cancel ho gayi, sab manage kar do",
    assistantPreview:
      "Sab manage ho gaya! AI-505 (DEL → BLR) cancel thi. Aapko zero fare difference par AI-807 (20:45) mein Seat 12A mil gayi hai, Chancery Pavilion check-in 00:15 par shift ho gaya, aur INR 6,850 ka DGCA claim (100% fare + INR 500 meal voucher) file ho gaya.",
    alternateOptions: [
      {
        flightNumber: "AI-807",
        airline: "Air India",
        departure: "20:45",
        arrival: "23:30",
        duration: "2h 45m",
        fareDiffLabel: "INR 0 Waiver",
        fareDiffInr: 0,
        hotelCheckinTime: "00:15",
        cabin: "Economy (Protected)",
      },
      {
        flightNumber: "6E-6412",
        airline: "IndiGo",
        departure: "21:30",
        arrival: "00:10",
        duration: "2h 40m",
        fareDiffLabel: "+INR 1,200",
        fareDiffInr: 1200,
        hotelCheckinTime: "00:55",
        cabin: "Economy",
      },
      {
        flightNumber: "QP-1359",
        airline: "Akasa Air",
        departure: "22:15",
        arrival: "00:55",
        duration: "2h 40m",
        fareDiffLabel: "+INR 850",
        fareDiffInr: 850,
        hotelCheckinTime: "01:40",
        cabin: "Economy",
      },
    ],
  },
  {
    id: "bom-goi",
    pnr: "BOM314",
    originCode: "BOM",
    originCity: "Mumbai",
    destCode: "GOI",
    destCity: "Goa",
    flightNumber: "6E-419",
    airline: "IndiGo",
    scheduledWindow: "16:00 – 17:15 IST",
    statusLabel: "DELAYED 210m",
    disruptionReason: "Airspace congestion and late incoming aircraft",
    isCancelled: false,
    rebookFlight: "AI-663 · 18:10",
    rebookAirline: "Air India",
    rebookDeparture: "18:10",
    rebookArrival: "19:25",
    rebookPnr: "TRBOM663",
    rebookTime: "Seat 12A · Protected waiver",
    hotelName: "Taj Resort & Convention Centre, Goa",
    hotelBookingId: "HTL-GOI-7715",
    originalCheckin: "18:00",
    hotelShift: "Check-in 20:10 (Fee waived)",
    hotelCode: "LCI-7715",
    claimAmount: "INR 500 Care",
    claimId: "CLM-TR-8842",
    claimType: "DGCA Delay Relief + ₹4,900 Refund Option",
    prompt: "Mumbai se Goa wali flight delay ho gayi, hotel aur claim manage karo",
    assistantPreview:
      "6E-419 (BOM → GOI) 210 min late thi. Protected waiver ke saath AI-663 (18:10) confirm ho gayi hai, Taj Resort Goa check-in 20:10 par shift ho gaya, aur INR 500 meal care + full refund option submit kar diya gaya.",
    alternateOptions: [
      {
        flightNumber: "AI-663",
        airline: "Air India",
        departure: "18:10",
        arrival: "19:25",
        duration: "1h 15m",
        fareDiffLabel: "INR 0 Waiver",
        fareDiffInr: 0,
        hotelCheckinTime: "20:10",
        cabin: "Economy (Protected)",
      },
      {
        flightNumber: "QP-1102",
        airline: "Akasa Air",
        departure: "19:00",
        arrival: "20:15",
        duration: "1h 15m",
        fareDiffLabel: "+INR 600",
        fareDiffInr: 600,
        hotelCheckinTime: "21:00",
        cabin: "Economy",
      },
    ],
  },
  {
    id: "hyd-ccu",
    pnr: "HYD501",
    originCode: "HYD",
    originCity: "Hyderabad",
    destCode: "CCU",
    destCity: "Kolkata",
    flightNumber: "UK-877",
    airline: "Air India Express",
    scheduledWindow: "19:45 – 21:55 IST",
    statusLabel: "CANCELLED",
    disruptionReason: "Severe crosswinds and runway maintenance window",
    isCancelled: true,
    rebookFlight: "6E-609 · 21:20",
    rebookAirline: "IndiGo",
    rebookDeparture: "21:20",
    rebookArrival: "23:25",
    rebookPnr: "TRHYD609",
    rebookTime: "Seat 12A · INR 0 diff",
    hotelName: "ITC Royal Bengal, Kolkata",
    hotelBookingId: "HTL-CCU-3309",
    originalCheckin: "22:45",
    hotelShift: "Check-in 00:10 (Fee waived)",
    hotelCode: "LCI-3309",
    claimAmount: "INR 500 Care",
    claimId: "CLM-TR-8843",
    claimType: "Weather / Runway Rebook + Meal Care",
    prompt: "Hyderabad se Kolkata flight cancel — rebook + hotel + claim",
    assistantPreview:
      "UK-877 (HYD → CCU) crosswinds ki wajah se cancel thi. IndiGo 6E-609 (21:20) book ho gayi hai, ITC Royal Bengal check-in 00:10 par shift ho gaya bina penalty ke, aur INR 500 meal care + free rebooking record ho gaya.",
    alternateOptions: [
      {
        flightNumber: "6E-609",
        airline: "IndiGo",
        departure: "21:20",
        arrival: "23:25",
        duration: "2h 05m",
        fareDiffLabel: "INR 0 Waiver",
        fareDiffInr: 0,
        hotelCheckinTime: "00:10",
        cabin: "Economy (Protected)",
      },
      {
        flightNumber: "AI-529",
        airline: "Air India",
        departure: "22:30",
        arrival: "00:35",
        duration: "2h 05m",
        fareDiffLabel: "+INR 950",
        fareDiffInr: 950,
        hotelCheckinTime: "01:20",
        cabin: "Economy",
      },
    ],
  },
  {
    id: "blr-del-hitl",
    pnr: "BLR709",
    originCode: "BLR",
    originCity: "Bengaluru",
    destCode: "DEL",
    destCity: "New Delhi",
    flightNumber: "SG-104",
    airline: "SpiceJet",
    scheduledWindow: "19:15 – 22:00 IST",
    statusLabel: "CANCELLED",
    disruptionReason: "Crew duty-time limit reached; free replacement seats sold out",
    isCancelled: true,
    requiresHitlApproval: true,
    hitlPrompt:
      "Free replacement seats are sold out. Book Akasa Air QP-1359 (+INR 850) to continue?",
    rebookFlight: "QP-1359 · 21:00",
    rebookAirline: "Akasa Air",
    rebookDeparture: "21:00",
    rebookArrival: "23:45",
    rebookPnr: "TRBLR359",
    rebookTime: "Seat 12A · +INR 850",
    hotelName: "The Lodhi, New Delhi",
    hotelBookingId: "HTL-DEL-6104",
    originalCheckin: "22:45",
    hotelShift: "Check-in 00:30 (Fee waived)",
    hotelCode: "LCI-6104",
    claimAmount: "INR 6,400",
    claimId: "CLM-TR-8844",
    claimType: "DGCA Cancellation Compensation",
    prompt: "Bangalore se Delhi SG-104 cancel ho gayi, sab manage kar do",
    assistantPreview:
      "SG-104 (BLR → DEL) cancel thi aur zero-fare waiver seats full thi. Aapki approval par Akasa Air QP-1359 (+INR 850, 21:00) lock ho gayi hai, The Lodhi check-in 00:30 par shift hua, aur INR 6,400 DGCA claim file ho gaya.",
    alternateOptions: [
      {
        flightNumber: "QP-1359",
        airline: "Akasa Air",
        departure: "21:00",
        arrival: "23:45",
        duration: "2h 45m",
        fareDiffLabel: "+INR 850",
        fareDiffInr: 850,
        hotelCheckinTime: "00:30",
        cabin: "Economy",
      },
      {
        flightNumber: "6E-2104",
        airline: "IndiGo",
        departure: "22:05",
        arrival: "00:50",
        duration: "2h 45m",
        fareDiffLabel: "+INR 1,450",
        fareDiffInr: 1450,
        hotelCheckinTime: "01:35",
        cabin: "Economy",
      },
    ],
  },
];

export const COMPARISON_ROWS = [
  {
    step: "Flight disruption check",
    without: "Refresh airline apps at the gate and wait 25+ minutes on IVR hold.",
    withAi: "One Hinglish or English message identifies PNR, disruption reason, and linked hotel.",
  },
  {
    step: "Alternate seat rebooking",
    without: "Stand in rebooking queues while remaining zero-difference seats sell out.",
    withAi: "Earliest protected-waiver seat (12A) is selected and reissued with a new PNR.",
  },
  {
    step: "Hotel check-in protection",
    without: "Risk a no-show cancellation or late-arrival penalty after 10 PM cutoff.",
    withAi: "Check-in window shifts automatically to arrival + 45m buffer with late-fee waiver.",
  },
  {
    step: "DGCA compensation filing",
    without: "Hunt through carrier refund portals, upload boarding passes, and chase receipts.",
    withAi: "Priority DGCA compensation claim (INR 4,000–7,500 + meal voucher) filed in-flow.",
  },
];

export const ORCHESTRATION_STEPS = [
  {
    num: "01",
    title: "Detect flight & linked hotel",
    method: "check_flight_status()",
    desc: "Understands Hinglish or English queries (route, flight number, or PNR) and pulls live status, disruption reason, and tied hotel booking.",
  },
  {
    num: "02",
    title: "Lock protected alternate seat",
    method: "find_alternate_flights()",
    desc: "Scans live options on the corridor, picks the earliest protected zero-fare-difference flight, or pauses for traveler approval when paid upgrades apply.",
  },
  {
    num: "03",
    title: "Shift hotel check-in window",
    method: "update_hotel_checkin()",
    desc: "Calculates new flight arrival plus a 45-minute airport transfer buffer and secures a fee-waived late check-in confirmation code.",
  },
  {
    num: "04",
    title: "Submit DGCA claim",
    method: "file_delay_claim()",
    desc: "Classifies cancellation or >3h delay eligibility, files the priority DGCA compensation + meal voucher claim, and returns the tracking ID.",
  },
];

export const COVERAGE_HIGHLIGHTS = [
  {
    label: "Domestic carriers",
    value: "Air India, IndiGo, Air India Express, Akasa Air, SpiceJet",
    detail: "Cross-airline protected waiver fallback when your original carrier cancels.",
  },
  {
    label: "Hotel protection",
    value: "Automated +45 min transfer buffer",
    detail: "Direct check-in shift with late-arrival penalty waiver (LCI confirmation code).",
  },
  {
    label: "DGCA eligibility",
    value: "CAR Section 3, Series M, Part IV",
    detail: "INR 5,000–10,000 cancellation caps, delay relief, INR 500 meal voucher, and 3–5 day settlement.",
  },
  {
    label: "Execution layer",
    value: "Graftcode WebSocket & MCP HTTP",
    detail: "Direct typed Python service methods — zero REST boilerplate or hand-written APIs.",
  },
];

export const LANDING_FAQS = [
  {
    q: "Do I have to pay a fare difference when TripRescue rebooks my flight?",
    a: "When an airline cancels or delays beyond the DGCA threshold, TripRescue prioritizes protected-waiver seats at INR 0 fare difference first. If zero-fare waiver seats are sold out, it pauses for explicit traveler approval before charging any fare difference.",
  },
  {
    q: "Can I type naturally in Hinglish or just drop a PNR?",
    a: "Yes. You can write conversational Hinglish like “Meri Delhi se Bangalore wali flight cancel ho gayi”, English like “Mumbai to Goa flight delayed”, or simply enter a PNR (DEL882, BOM314, HYD501, BLR709) or flight code (AI-505, 6E-419, UK-877, SG-104) — or speak hands-free with the mic.",
  },
  {
    q: "How does hotel late check-in protection work?",
    a: "Once your new alternate flight is booked, TripRescue adds a 45-minute airport transfer buffer to the updated arrival timestamp and updates your hotel reservation with a late-fee waiver confirmation code (e.g. LCI-4920).",
  },
  {
    q: "Why are the Landing Page and the Recovery Desk separated?",
    a: "The landing page helps travelers explore disruption scenarios, preview alternate flight choices, and estimate DGCA compensation without clutter. Clicking Open Recovery Desk launches the full workspace with live flight, hotel, and claim updates.",
  },
];
