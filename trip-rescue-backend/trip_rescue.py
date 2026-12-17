from datetime import datetime, timedelta, timezone
import hashlib
import json
import math
import os
import re
import time
import urllib.error
import urllib.request

_IST = timezone(timedelta(hours=5, minutes=30))

_AIRPORTS = {
    "DEL": {
        "city": "New Delhi",
        "lat": 28.5562,
        "lon": 77.1000,
        "hotel": "The Lodhi, New Delhi",
        "aliases": ["del", "delhi", "new delhi", "indira gandhi"],
    },
    "BOM": {
        "city": "Mumbai",
        "lat": 19.0896,
        "lon": 72.8656,
        "hotel": "Taj Lands End, Mumbai",
        "aliases": ["bom", "mumbai", "bombay"],
    },
    "BLR": {
        "city": "Bengaluru",
        "lat": 13.1986,
        "lon": 77.7066,
        "hotel": "The Chancery Pavilion, Bengaluru",
        "aliases": ["blr", "bangalore", "bengaluru"],
    },
    "MAA": {
        "city": "Chennai",
        "lat": 12.9941,
        "lon": 80.1709,
        "hotel": "ITC Grand Chola, Chennai",
        "aliases": ["maa", "chennai", "madras"],
    },
    "CCU": {
        "city": "Kolkata",
        "lat": 22.6547,
        "lon": 88.4467,
        "hotel": "ITC Royal Bengal, Kolkata",
        "aliases": ["ccu", "kolkata", "calcutta"],
    },
    "HYD": {
        "city": "Hyderabad",
        "lat": 17.2403,
        "lon": 78.4294,
        "hotel": "Park Hyatt, Hyderabad",
        "aliases": ["hyd", "hyderabad"],
    },
    "GOI": {
        "city": "Goa",
        "lat": 15.3808,
        "lon": 73.8314,
        "hotel": "Taj Resort & Convention Centre, Goa",
        "aliases": ["goi", "goa", "dabolim", "mopa", "gox"],
    },
    "PNQ": {
        "city": "Pune",
        "lat": 18.5822,
        "lon": 73.9197,
        "hotel": "JW Marriott Hotel, Pune",
        "aliases": ["pnq", "pune"],
    },
    "AMD": {
        "city": "Ahmedabad",
        "lat": 23.0772,
        "lon": 72.6347,
        "hotel": "Taj Skyline, Ahmedabad",
        "aliases": ["amd", "ahmedabad"],
    },
    "JAI": {
        "city": "Jaipur",
        "lat": 26.8242,
        "lon": 75.8122,
        "hotel": "Rambagh Palace, Jaipur",
        "aliases": ["jai", "jaipur"],
    },
    "COK": {
        "city": "Kochi",
        "lat": 10.1520,
        "lon": 76.4019,
        "hotel": "Grand Hyatt Kochi Bolgatty",
        "aliases": ["cok", "kochi", "cochin"],
    },
    "LKO": {
        "city": "Lucknow",
        "lat": 26.7606,
        "lon": 80.8893,
        "hotel": "Taj Mahal, Lucknow",
        "aliases": ["lko", "lucknow"],
    },
    "GAU": {
        "city": "Guwahati",
        "lat": 26.1061,
        "lon": 91.5859,
        "hotel": "Radisson Blu Hotel, Guwahati",
        "aliases": ["gau", "guwahati"],
    },
    "IXC": {
        "city": "Chandigarh",
        "lat": 30.6735,
        "lon": 76.7885,
        "hotel": "JW Marriott Hotel, Chandigarh",
        "aliases": ["ixc", "chandigarh"],
    },
    "PAT": {
        "city": "Patna",
        "lat": 25.5913,
        "lon": 85.0880,
        "hotel": "Hotel Maurya, Patna",
        "aliases": ["pat", "patna"],
    },
    "BBI": {
        "city": "Bhubaneswar",
        "lat": 20.2444,
        "lon": 85.8178,
        "hotel": "Mayfair Lagoon, Bhubaneswar",
        "aliases": ["bbi", "bhubaneswar"],
    },
    "VNS": {
        "city": "Varanasi",
        "lat": 25.4524,
        "lon": 82.8593,
        "hotel": "Taj Ganges, Varanasi",
        "aliases": ["vns", "varanasi", "banaras"],
    },
    "SXR": {
        "city": "Srinagar",
        "lat": 33.9871,
        "lon": 74.7742,
        "hotel": "The LaLiT Grand Palace, Srinagar",
        "aliases": ["sxr", "srinagar", "kashmir"],
    },
    "UDR": {
        "city": "Udaipur",
        "lat": 24.6177,
        "lon": 73.8961,
        "hotel": "Taj Lake Palace, Udaipur",
        "aliases": ["udr", "udaipur"],
    },
    "TRV": {
        "city": "Thiruvananthapuram",
        "lat": 8.4821,
        "lon": 76.9201,
        "hotel": "Hilton Garden Inn, Trivandrum",
        "aliases": ["trv", "trivandrum", "thiruvananthapuram"],
    },
    "DXB": {
        "city": "Dubai",
        "lat": 25.2532,
        "lon": 55.3657,
        "hotel": "JW Marriott Marquis, Dubai",
        "aliases": ["dxb", "dubai"],
    },
    "SIN": {
        "city": "Singapore",
        "lat": 1.3644,
        "lon": 103.9915,
        "hotel": "Marina Bay Sands, Singapore",
        "aliases": ["sin", "singapore"],
    },
}

_AIRLINES = {
    "AI": "Air India",
    "6E": "IndiGo",
    "QP": "Akasa Air",
    "UK": "Air India Express",
    "IX": "Air India Express",
    "SG": "SpiceJet",
    "9I": "Alliance Air",
    "EK": "Emirates",
    "SQ": "Singapore Airlines",
}

_FLIGHT_CATALOG = [
    {
        "aliases": ["ai-505", "ai505", "del882"],
        "route": ("DEL", "BLR"),
        "pnr": "DEL882",
        "flight_number": "AI-505",
        "airline": "Air India",
        "origin_code": "DEL",
        "origin_city": "New Delhi",
        "destination_code": "BLR",
        "destination_city": "Bengaluru",
        "scheduled_departure": "2026-12-15T18:30:00+05:30",
        "scheduled_arrival": "2026-12-15T21:15:00+05:30",
        "status": "CANCELLED",
        "delay_minutes": 0,
        "reason": "Operational crew rotation shortage at DEL Terminal 3",
        "passenger_name": "Riyanshi Sharma",
        "hotel_name": "The Chancery Pavilion, Bengaluru",
        "hotel_booking_id": "HTL-BLR-4920",
        "original_checkin": "2026-12-15T22:00:00+05:30",
        "ticket_price_inr": 6850,
    },
    {
        "aliases": ["6e-419", "6e419", "bom314"],
        "route": ("BOM", "GOI"),
        "pnr": "BOM314",
        "flight_number": "6E-419",
        "airline": "IndiGo",
        "origin_code": "BOM",
        "origin_city": "Mumbai",
        "destination_code": "GOI",
        "destination_city": "Goa",
        "scheduled_departure": "2026-12-15T16:00:00+05:30",
        "scheduled_arrival": "2026-12-15T17:15:00+05:30",
        "status": "DELAYED",
        "delay_minutes": 210,
        "reason": "Airspace congestion and late incoming aircraft",
        "passenger_name": "Riyanshi Sharma",
        "hotel_name": "Taj Resort & Convention Centre, Goa",
        "hotel_booking_id": "HTL-GOI-7715",
        "original_checkin": "2026-12-15T18:00:00+05:30",
        "ticket_price_inr": 4900,
    },
    {
        "aliases": ["uk-877", "uk877", "hyd501"],
        "route": ("HYD", "CCU"),
        "pnr": "HYD501",
        "flight_number": "UK-877",
        "airline": "Air India Express",
        "origin_code": "HYD",
        "origin_city": "Hyderabad",
        "destination_code": "CCU",
        "destination_city": "Kolkata",
        "scheduled_departure": "2026-12-15T19:45:00+05:30",
        "scheduled_arrival": "2026-12-15T21:55:00+05:30",
        "status": "CANCELLED",
        "delay_minutes": 0,
        "reason": "Severe crosswinds and runway maintenance window",
        "passenger_name": "Riyanshi Sharma",
        "hotel_name": "ITC Royal Bengal, Kolkata",
        "hotel_booking_id": "HTL-CCU-3309",
        "original_checkin": "2026-12-15T22:45:00+05:30",
        "ticket_price_inr": 5600,
    },
    {
        "aliases": ["sg-104", "sg104", "blr709"],
        "route": ("BLR", "DEL"),
        "pnr": "BLR709",
        "flight_number": "SG-104",
        "airline": "SpiceJet",
        "origin_code": "BLR",
        "origin_city": "Bengaluru",
        "destination_code": "DEL",
        "destination_city": "New Delhi",
        "scheduled_departure": "2026-12-15T19:15:00+05:30",
        "scheduled_arrival": "2026-12-15T22:00:00+05:30",
        "status": "CANCELLED",
        "delay_minutes": 0,
        "reason": "Crew duty-time limit reached; zero-fare replacement seats sold out",
        "passenger_name": "Riyanshi Sharma",
        "hotel_name": "The Lodhi, New Delhi",
        "hotel_booking_id": "HTL-DEL-6104",
        "original_checkin": "2026-12-15T22:45:00+05:30",
        "ticket_price_inr": 6400,
    },
]

_ALTERNATE_OPTIONS_BY_ROUTE = {
    ("DEL", "BLR"): [
        {
            "flight_number": "AI-807",
            "airline": "Air India",
            "departure_time": "2026-12-15T20:45:00+05:30",
            "arrival_time": "2026-12-15T23:30:00+05:30",
            "duration_minutes": 165,
            "seats_left": 4,
            "fare_difference_inr": 0,
            "cabin_class": "Economy (Protected Waiver)",
            "available_seats": ["12A (Window)", "12C (Aisle)", "14F (Window)"],
        },
        {
            "flight_number": "6E-6412",
            "airline": "IndiGo",
            "departure_time": "2026-12-15T21:30:00+05:30",
            "arrival_time": "2026-12-16T00:10:00+05:30",
            "duration_minutes": 160,
            "seats_left": 7,
            "fare_difference_inr": 1200,
            "cabin_class": "Economy",
            "available_seats": ["8A (Window)", "8C (Aisle)", "11F (Window)"],
        },
        {
            "flight_number": "QP-1359",
            "airline": "Akasa Air",
            "departure_time": "2026-12-15T22:15:00+05:30",
            "arrival_time": "2026-12-16T00:55:00+05:30",
            "duration_minutes": 160,
            "seats_left": 9,
            "fare_difference_inr": 850,
            "cabin_class": "Economy",
            "available_seats": ["15A (Window)", "15C (Aisle)", "18F (Window)"],
        },
    ],
    ("BOM", "GOI"): [
        {
            "flight_number": "AI-663",
            "airline": "Air India",
            "departure_time": "2026-12-15T18:10:00+05:30",
            "arrival_time": "2026-12-15T19:25:00+05:30",
            "duration_minutes": 75,
            "seats_left": 5,
            "fare_difference_inr": 0,
            "cabin_class": "Economy (Protected Waiver)",
            "available_seats": ["10A (Window)", "10C (Aisle)", "14F (Window)"],
        },
        {
            "flight_number": "QP-1102",
            "airline": "Akasa Air",
            "departure_time": "2026-12-15T19:00:00+05:30",
            "arrival_time": "2026-12-15T20:15:00+05:30",
            "duration_minutes": 75,
            "seats_left": 8,
            "fare_difference_inr": 600,
            "cabin_class": "Economy",
            "available_seats": ["6A (Window)", "6C (Aisle)", "11F (Window)"],
        },
    ],
    ("HYD", "CCU"): [
        {
            "flight_number": "6E-609",
            "airline": "IndiGo",
            "departure_time": "2026-12-15T21:20:00+05:30",
            "arrival_time": "2026-12-15T23:25:00+05:30",
            "duration_minutes": 125,
            "seats_left": 6,
            "fare_difference_inr": 0,
            "cabin_class": "Economy (Protected Waiver)",
            "available_seats": ["12A (Window)", "12C (Aisle)", "16F (Window)"],
        },
        {
            "flight_number": "AI-529",
            "airline": "Air India",
            "departure_time": "2026-12-15T22:30:00+05:30",
            "arrival_time": "2026-12-16T00:35:00+05:30",
            "duration_minutes": 125,
            "seats_left": 3,
            "fare_difference_inr": 950,
            "cabin_class": "Economy",
            "available_seats": ["9A (Window)", "9C (Aisle)", "14F (Window)"],
        },
    ],
    ("BLR", "DEL"): [
        {
            "flight_number": "QP-1359",
            "airline": "Akasa Air",
            "departure_time": "2026-12-15T21:00:00+05:30",
            "arrival_time": "2026-12-15T23:45:00+05:30",
            "duration_minutes": 165,
            "seats_left": 5,
            "fare_difference_inr": 850,
            "cabin_class": "Economy",
            "available_seats": ["12A (Window)", "12C (Aisle)", "14F (Window)"],
        },
        {
            "flight_number": "6E-2104",
            "airline": "IndiGo",
            "departure_time": "2026-12-15T22:05:00+05:30",
            "arrival_time": "2026-12-16T00:50:00+05:30",
            "duration_minutes": 165,
            "seats_left": 8,
            "fare_difference_inr": 1450,
            "cabin_class": "Economy",
            "available_seats": ["7A (Window)", "7C (Aisle)", "11F (Window)"],
        },
    ],
}

_ACTIVE_CLAIMS: list[dict] = []
_HOTEL_UPDATES: dict[str, str] = {}
_BOOKED_FLIGHTS: dict[str, str] = {}
_CAB_BOOKINGS: dict[str, dict] = {}
_DYNAMIC_RECORDS: dict[str, dict] = {}


def _parse_ist_datetime(value: str) -> datetime | None:
    raw = (value or "").strip()
    if not raw:
        return None
    try:
        dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=_IST)
    return dt.astimezone(_IST)


def _extract_user_meeting_time(
    user_query: str, reference_dt: datetime
) -> tuple[datetime, str] | None:
    q = (user_query or "").strip()
    if not q:
        return None

    context_pattern = re.search(
        r"\b(?:meeting|call|dinner|presentation|conference|session|interview|event|subah|raat|shaam|baje)\b",
        q,
        re.IGNORECASE,
    )
    if not context_pattern:
        return None

    # Match 12h (e.g. 9am, 10:30 pm, 8 baje) or 24h (e.g. 22:15) clock expressions.
    ampm_match = re.search(
        r"\b(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*(am|pm)\b",
        q,
        re.IGNORECASE,
    )
    hinglish_match = re.search(
        r"\b(subah|morning|raat|night|shaam|evening)?\s*(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*baje\b",
        q,
        re.IGNORECASE,
    )
    h24_match = re.search(r"\b([01]?\d|2[0-3]):([0-5]\d)\b", q)

    hour: int | None = None
    minute = 0
    if ampm_match:
        hour = int(ampm_match.group(1))
        minute = int(ampm_match.group(2) or 0)
        meridiem = ampm_match.group(3).lower()
        if meridiem == "pm" and hour != 12:
            hour += 12
        elif meridiem == "am" and hour == 12:
            hour = 0
    elif hinglish_match:
        period = (hinglish_match.group(1) or "").lower()
        hour = int(hinglish_match.group(2))
        minute = int(hinglish_match.group(3) or 0)
        if period in ("raat", "night", "shaam", "evening") and hour < 12:
            hour += 12
        elif period in ("subah", "morning") and hour == 12:
            hour = 0
    elif h24_match:
        hour = int(h24_match.group(1))
        minute = int(h24_match.group(2))

    if hour is None:
        return None

    base_day = reference_dt.replace(hour=hour, minute=minute, second=0, microsecond=0)
    # Morning commitments on an evening-flight query naturally belong to the next morning.
    if reference_dt.hour >= 12 and hour < 12:
        base_day += timedelta(days=1)

    label_kind = "dinner" if "dinner" in q.lower() else "commitment"
    if "meeting" in q.lower():
        label_kind = "meeting"
    elif "call" in q.lower():
        label_kind = "call"

    return base_day, f"{base_day.strftime('%H:%M IST')} {label_kind}"


def _seed_int(text: str) -> int:
    return int(hashlib.sha256(text.encode("utf-8")).hexdigest()[:8], 16)


def _estimate_duration_minutes(origin_code: str, dest_code: str) -> int:
    o = _AIRPORTS.get(origin_code)
    d = _AIRPORTS.get(dest_code)
    if not o or not d or origin_code == dest_code:
        return 115
    r = 6371.0
    lat1, lon1 = math.radians(o["lat"]), math.radians(o["lon"])
    lat2, lon2 = math.radians(d["lat"]), math.radians(d["lon"])
    dlat, dlon = lat2 - lat1, lon2 - lon1
    a = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon / 2) ** 2
    km = 2 * r * math.asin(math.sqrt(a))
    # Average cruise + taxi time rounded to nearest 5 minutes.
    mins = int(round((km / 760.0) * 60 + 35))
    return max(55, min(360, ((mins + 2) // 5) * 5))


def _extract_airports_in_order(query_lower: str) -> list[str]:
    hits: list[tuple[int, str]] = []
    for code, info in _AIRPORTS.items():
        earliest: int | None = None
        for alias in info["aliases"]:
            match = re.search(rf"\b{re.escape(alias)}\b", query_lower)
            if match:
                pos = match.start()
                if earliest is None or pos < earliest:
                    earliest = pos
        if earliest is not None:
            hits.append((earliest, code))
    hits.sort(key=lambda item: item[0])
    ordered: list[str] = []
    for _, code in hits:
        if code not in ordered:
            ordered.append(code)
    return ordered


def _extract_flight_number(query: str) -> tuple[str, str] | None:
    match = re.search(r"\b(6E|AI|QP|UK|IX|SG|9I|EK|SQ)[-\s]?(\d{2,4})\b", query.upper())
    if not match:
        return None
    prefix, num = match.group(1), match.group(2)
    return f"{prefix}-{num}", _AIRLINES.get(prefix, "IndiGo")


def _extract_airline_mention(query_lower: str) -> tuple[str, str] | None:
    checks = [
        ("air india express", ("IX", "Air India Express")),
        ("air india", ("AI", "Air India")),
        ("indigo", ("6E", "IndiGo")),
        ("akasa", ("QP", "Akasa Air")),
        ("spicejet", ("SG", "SpiceJet")),
        ("vistara", ("UK", "Air India Express")),
    ]
    for keyword, result in checks:
        if keyword in query_lower:
            return result
    return None


def _extract_pnr(query: str, flight_num: str | None) -> str | None:
    explicit = re.search(r"\bpnr\s*[:#-]?\s*([A-Z0-9]{5,7})\b", query.upper())
    if explicit:
        return explicit.group(1)
    for token in re.findall(r"\b[A-Z0-9]{6}\b", query.upper()):
        if any(c.isalpha() for c in token) and any(c.isdigit() for c in token):
            if flight_num and token == flight_num.replace("-", ""):
                continue
            return token
    return None


def _extract_disruption_status(query_lower: str) -> tuple[str, int, str]:
    delay_hours = re.search(r"(\d+(?:\.\d+)?)\s*(?:hr|hrs|hour|hours|ghante)", query_lower)
    delay_mins = re.search(r"(\d{2,3})\s*(?:m|min|mins|minutes)", query_lower)

    if any(word in query_lower for word in ["delay", "late", "late hai", "delayed"]):
        mins = 195
        if delay_hours:
            mins = max(60, int(float(delay_hours.group(1)) * 60))
        elif delay_mins:
            mins = max(30, int(delay_mins.group(1)))
        return "DELAYED", mins, "Airspace congestion and late incoming aircraft rotation"

    if any(word in query_lower for word in ["cancel", "cancelled", "canceled", "radd"]):
        return "CANCELLED", 0, "Operational crew rotation and schedule disruption"

    return "DELAYED", 190, "Operational turnaround delay at departure terminal"


def _register_record(rec: dict) -> None:
    _DYNAMIC_RECORDS[f"PNR:{rec['pnr'].upper()}"] = rec
    _DYNAMIC_RECORDS[f"FLT:{rec['flight_number'].upper()}"] = rec
    _DYNAMIC_RECORDS[f"HTL:{rec['hotel_booking_id'].upper()}"] = rec


def _build_dynamic_record(
    origin_code: str,
    dest_code: str,
    flight_number: str,
    airline: str,
    pnr: str,
    status: str,
    delay_minutes: int,
    reason: str,
) -> dict:
    seed = _seed_int(f"{origin_code}-{dest_code}-{flight_number}-{pnr}")
    duration = _estimate_duration_minutes(origin_code, dest_code)
    now_ist = datetime.now(_IST).replace(second=0, microsecond=0)
    dep_dt = now_ist + timedelta(minutes=30)
    arr_dt = dep_dt + timedelta(minutes=duration)
    checkin_dt = arr_dt + timedelta(minutes=45)

    dest_info = _AIRPORTS.get(dest_code, {"city": dest_code, "hotel": f"Grand Residency, {dest_code}"})
    orig_info = _AIRPORTS.get(origin_code, {"city": origin_code})
    hotel_suffix = 1100 + (seed % 8800)
    hotel_id = f"HTL-{dest_code}-{hotel_suffix}"

    rec = {
        "pnr": pnr,
        "flight_number": flight_number,
        "airline": airline,
        "origin_code": origin_code,
        "origin_city": orig_info["city"],
        "destination_code": dest_code,
        "destination_city": dest_info["city"],
        "scheduled_departure": dep_dt.isoformat(),
        "scheduled_arrival": arr_dt.isoformat(),
        "status": status,
        "delay_minutes": delay_minutes,
        "reason": reason,
        "passenger_name": "Riyanshi Sharma",
        "hotel_name": dest_info["hotel"],
        "hotel_booking_id": hotel_id,
        "original_checkin": checkin_dt.isoformat(),
        "ticket_price_inr": 4500 + ((seed % 7) * 550),
    }
    _register_record(rec)
    return rec


def _match_flight_record(flight_query: str) -> dict | None:
    """Match a flagship scenario, previously resolved booking, or any custom route/flight/PNR."""
    raw = (flight_query or "").strip()
    if not raw:
        return None
    query_lower = raw.lower()

    # 1. Exact flight-number or PNR match against flagship scenarios
    for record in _FLIGHT_CATALOG:
        if any(alias in query_lower for alias in record["aliases"]):
            _register_record(record)
            return record

    # 2. Match previously created dynamic records by PNR or flight code
    flight_hit = _extract_flight_number(raw)
    if flight_hit and f"FLT:{flight_hit[0]}" in _DYNAMIC_RECORDS:
        return _DYNAMIC_RECORDS[f"FLT:{flight_hit[0]}"]
    pnr_hit = _extract_pnr(raw, flight_hit[0] if flight_hit else None)
    if pnr_hit and f"PNR:{pnr_hit}" in _DYNAMIC_RECORDS:
        return _DYNAMIC_RECORDS[f"PNR:{pnr_hit}"]

    # 3. Ordered airport match against flagship routes (only when both endpoints match flagship)
    airports = _extract_airports_in_order(query_lower)
    if len(airports) >= 2:
        route_pair = (airports[0], airports[1])
        for record in _FLIGHT_CATALOG:
            if record["route"] == route_pair:
                _register_record(record)
                return record

    # 4. If no route, no flight number, and no PNR exist in query -> return None (no silent DEL->BLR fallback!)
    if not airports and not flight_hit and not pnr_hit:
        return None

    # 5. Synthesize a consistent dynamic booking for any custom route/flight/PNR
    origin_code = airports[0] if len(airports) >= 1 else "DEL"
    if len(airports) >= 2:
        dest_code = airports[1]
    else:
        fallback_hubs = ["BOM", "BLR", "MAA", "PNQ", "HYD", "GOI"]
        seed = _seed_int(raw)
        candidates = [c for c in fallback_hubs if c != origin_code]
        dest_code = candidates[seed % len(candidates)]

    airline_hit = _extract_airline_mention(query_lower)
    seed = _seed_int(f"{origin_code}-{dest_code}-{raw}")
    if flight_hit:
        flight_number, airline = flight_hit
    elif airline_hit:
        prefix, airline = airline_hit
        flight_number = f"{prefix}-{100 + (seed % 850)}"
    else:
        default_prefix = ["6E", "AI", "QP", "SG"][seed % 4]
        flight_number = f"{default_prefix}-{100 + (seed % 850)}"
        airline = _AIRLINES[default_prefix]

    pnr = pnr_hit or f"{origin_code}{100 + (seed % 899)}"
    status, delay_minutes, reason = _extract_disruption_status(query_lower)
    return _build_dynamic_record(
        origin_code=origin_code,
        dest_code=dest_code,
        flight_number=flight_number,
        airline=airline,
        pnr=pnr,
        status=status,
        delay_minutes=delay_minutes,
        reason=reason,
    )


def _generate_alternate_options(
    origin_code: str,
    dest_code: str,
    original_flight: str,
) -> list[dict]:
    route_key = (origin_code, dest_code)
    if route_key in _ALTERNATE_OPTIONS_BY_ROUTE:
        return _ALTERNATE_OPTIONS_BY_ROUTE[route_key]

    duration = _estimate_duration_minutes(origin_code, dest_code)
    seed = _seed_int(f"alt-{origin_code}-{dest_code}-{original_flight}")
    orig_prefix = original_flight.split("-")[0] if "-" in original_flight else "AI"

    carriers = [
        ("AI", "Air India"),
        ("6E", "IndiGo"),
        ("QP", "Akasa Air"),
        ("UK", "Air India Express"),
    ]
    # Prefer a distinct carrier first for resilient protection
    ordered_carriers = [c for c in carriers if c[0] != orig_prefix] + [
        c for c in carriers if c[0] == orig_prefix
    ]

    now_ist = datetime.now(_IST).replace(second=0, microsecond=0)
    # Round up to next 15-minute slot + 90m departure window
    minute_pad = (15 - (now_ist.minute % 15)) % 15
    base_dep = now_ist + timedelta(minutes=90 + minute_pad)

    seat_sets = [
        ["12A (Window)", "12C (Aisle)", "14F (Window)"],
        ["8A (Window)", "8C (Aisle)", "11F (Window)"],
        ["15A (Window)", "15C (Aisle)", "18F (Window)"],
    ]
    options: list[dict] = []
    for idx in range(3):
        prefix, airline = ordered_carriers[idx % len(ordered_carriers)]
        dep = base_dep + timedelta(minutes=idx * 55)
        arr = dep + timedelta(minutes=duration)
        num = 210 + ((seed + idx * 137) % 770)
        options.append(
            {
                "flight_number": f"{prefix}-{num}",
                "airline": airline,
                "departure_time": dep.isoformat(),
                "arrival_time": arr.isoformat(),
                "duration_minutes": duration,
                "seats_left": 3 + ((seed + idx * 3) % 7),
                "fare_difference_inr": 0 if idx == 0 else (650 + idx * 300),
                "cabin_class": "Economy (Protected Waiver)" if idx == 0 else "Economy",
                "available_seats": seat_sets[idx % len(seat_sets)],
            }
        )
    return options


def _build_new_pnr(origin_code: str, flight_number: str) -> str:
    digits = flight_number.replace("-", "")[-3:]
    return f"TR{origin_code}{digits}"


def _resolve_seat_label(chosen: dict, requested_seat: str) -> str:
    available = chosen.get("available_seats") or ["12A (Window)", "12C (Aisle)", "14F (Window)"]
    raw = (requested_seat or "").strip()
    if not raw:
        return available[0]
    raw_upper = raw.upper()
    for seat in available:
        seat_code = seat.split(" ")[0].upper()
        if raw_upper == seat.upper() or raw_upper == seat_code:
            return seat
    return raw


def _build_alternate_payload(
    orig: str,
    dest: str,
    options: list[dict],
    chosen: dict,
    confirmed: bool,
    seat_label: str,
    requires_approval: bool,
) -> dict:
    new_pnr = _build_new_pnr(orig, chosen["flight_number"])
    if confirmed:
        summary = (
            f"Booked {chosen['airline']} {chosen['flight_number']} ({orig}->{dest}, Seat {seat_label}) "
            f"departing {chosen['departure_time']}, arriving {chosen['arrival_time']} "
            f"(fare difference INR {chosen['fare_difference_inr']})."
        )
    elif requires_approval:
        summary = (
            f"No zero-fare replacement seats left on {orig}->{dest}. "
            f"Review {len(options)} paid options starting at INR {chosen['fare_difference_inr']} "
            f"({chosen['airline']} {chosen['flight_number']}) and choose a flight to confirm."
        )
    else:
        summary = (
            f"Found {len(options)} alternate flights on {orig}->{dest} "
            f"(earliest: {chosen['airline']} {chosen['flight_number']} at {chosen['departure_time']}, "
            f"fare difference INR {chosen['fare_difference_inr']}). Pick a flight and seat to confirm."
        )

    return {
        "success": True,
        "booked_flight_number": chosen["flight_number"] if confirmed else "",
        "booked_airline": chosen["airline"] if confirmed else "",
        "departure_time": chosen["departure_time"],
        "arrival_time": chosen["arrival_time"],
        "seat_number": seat_label if confirmed else "",
        "new_pnr": new_pnr if confirmed else "",
        "fare_difference_inr": chosen["fare_difference_inr"],
        "requires_approval": requires_approval,
        "options": options,
        "summary": summary,
    }


def _find_hotel_record(hotel_booking_id: str) -> dict | None:
    target = (hotel_booking_id or "").strip().upper()
    if f"HTL:{target}" in _DYNAMIC_RECORDS:
        return _DYNAMIC_RECORDS[f"HTL:{target}"]
    for record in _FLIGHT_CATALOG:
        if record["hotel_booking_id"].upper() == target:
            return record
    return None


def _find_flight_by_pnr_or_code(pnr: str, disrupted_flight: str) -> dict | None:
    pnr_norm = (pnr or "").strip().upper()
    code_norm = (disrupted_flight or "").strip().upper()
    if pnr_norm and f"PNR:{pnr_norm}" in _DYNAMIC_RECORDS:
        return _DYNAMIC_RECORDS[f"PNR:{pnr_norm}"]
    if code_norm and f"FLT:{code_norm}" in _DYNAMIC_RECORDS:
        return _DYNAMIC_RECORDS[f"FLT:{code_norm}"]
    for record in _FLIGHT_CATALOG:
        if record["pnr"].upper() == pnr_norm or record["flight_number"].upper() == code_norm:
            return record
    return None


class TripRescueService:
    """Stateless-facade TripRescue AI backend exposed via Graftcode and MCP."""

    @staticmethod
    def check_flight_status(flight_query: str) -> str:
        """Check disruption status and linked hotel reservation for any flight, route, or PNR query."""
        rec = _match_flight_record(flight_query)
        if rec is None:
            payload = {
                "found": False,
                "pnr": "",
                "flight_number": "",
                "airline": "",
                "origin_code": "",
                "origin_city": "",
                "destination_code": "",
                "destination_city": "",
                "scheduled_departure": "",
                "scheduled_arrival": "",
                "status": "NOT_SPECIFIED",
                "delay_minutes": 0,
                "reason": "No route, flight number, or PNR detected in query.",
                "passenger_name": "",
                "hotel_name": "",
                "hotel_booking_id": "",
                "original_checkin": "",
                "ticket_price_inr": 0,
                "summary": (
                    "Could not detect a flight number, PNR, or airport route in your message. "
                    "Share a route (e.g. Chennai to Pune), flight code (e.g. AI-505 or SG-104), or PNR (e.g. DEL882)."
                ),
            }
            return json.dumps(payload)

        hotel_id = rec["hotel_booking_id"]
        current_checkin = _HOTEL_UPDATES.get(hotel_id, rec["original_checkin"])

        payload = {
            "found": True,
            "pnr": rec["pnr"],
            "flight_number": rec["flight_number"],
            "airline": rec["airline"],
            "origin_code": rec["origin_code"],
            "origin_city": rec["origin_city"],
            "destination_code": rec["destination_code"],
            "destination_city": rec["destination_city"],
            "scheduled_departure": rec["scheduled_departure"],
            "scheduled_arrival": rec["scheduled_arrival"],
            "status": rec["status"],
            "delay_minutes": rec["delay_minutes"],
            "reason": rec["reason"],
            "passenger_name": rec["passenger_name"],
            "hotel_name": rec["hotel_name"],
            "hotel_booking_id": hotel_id,
            "original_checkin": current_checkin,
            "ticket_price_inr": rec["ticket_price_inr"],
            "summary": (
                f"{rec['airline']} {rec['flight_number']} ({rec['origin_code']}->{rec['destination_code']}) "
                f"is {rec['status']}. Reason: {rec['reason']}."
            ),
        }
        return json.dumps(payload)

    @staticmethod
    def find_alternate_flights(
        origin_code: str,
        destination_code: str,
        original_flight: str,
        auto_book: bool,
    ) -> str:
        """Search alternate flights for any disrupted route and optionally confirm protected zero-fare rebooking."""
        orig = (origin_code or "").strip().upper() or "DEL"
        dest = (destination_code or "").strip().upper() or "BLR"
        options = _generate_alternate_options(orig, dest, original_flight or "")

        chosen = options[0]
        has_free_waiver = chosen["fare_difference_inr"] == 0
        confirmed = bool(auto_book) and has_free_waiver
        requires_approval = not has_free_waiver
        seat_label = _resolve_seat_label(chosen, "")

        if confirmed:
            _BOOKED_FLIGHTS[(original_flight or "").strip().upper()] = chosen["flight_number"]

        payload = _build_alternate_payload(
            orig=orig,
            dest=dest,
            options=options,
            chosen=chosen,
            confirmed=confirmed,
            seat_label=seat_label,
            requires_approval=requires_approval,
        )
        return json.dumps(payload)

    @staticmethod
    def confirm_alternate_flight(
        origin_code: str,
        destination_code: str,
        original_flight: str,
        selected_flight: str,
        seat_number: str,
    ) -> str:
        """Confirm a traveler-selected alternate flight and seat on a disrupted route."""
        orig = (origin_code or "").strip().upper() or "DEL"
        dest = (destination_code or "").strip().upper() or "BLR"
        options = _generate_alternate_options(orig, dest, original_flight or "")

        target = (selected_flight or "").strip().upper().replace(" ", "")
        target_compact = target.replace("-", "")
        chosen = None
        for opt in options:
            code_upper = opt["flight_number"].upper()
            if code_upper == target or code_upper.replace("-", "") == target_compact:
                chosen = opt
                break

        if chosen is None:
            raise ValueError(
                f"Alternate flight '{selected_flight}' is not available on {orig}->{dest}."
            )

        _BOOKED_FLIGHTS[(original_flight or "").strip().upper()] = chosen["flight_number"]
        seat_label = _resolve_seat_label(chosen, seat_number)

        payload = _build_alternate_payload(
            orig=orig,
            dest=dest,
            options=options,
            chosen=chosen,
            confirmed=True,
            seat_label=seat_label,
            requires_approval=False,
        )
        return json.dumps(payload)

    @staticmethod
    def update_hotel_checkin(
        hotel_booking_id: str,
        new_checkin_time: str,
        reason: str,
    ) -> str:
        """Update a linked hotel reservation to late check-in due to flight disruption."""
        rec = _find_hotel_record(hotel_booking_id)
        booking_id = (hotel_booking_id or "").strip().upper() or "HTL-TR-1001"

        if rec is None:
            parts = booking_id.split("-")
            city_code = parts[1] if len(parts) >= 3 else ""
            hotel_name = _AIRPORTS.get(city_code, {}).get("hotel", f"Partner Hotel ({booking_id})")
            previous = _HOTEL_UPDATES.get(booking_id, "2026-12-15T22:00:00+05:30")
        else:
            booking_id = rec["hotel_booking_id"]
            hotel_name = rec["hotel_name"]
            previous = _HOTEL_UPDATES.get(booking_id, rec["original_checkin"])

        updated = (new_checkin_time or "").strip() or (
            (datetime.now(_IST) + timedelta(hours=3)).replace(second=0, microsecond=0).isoformat()
        )
        _HOTEL_UPDATES[booking_id] = updated
        suffix = booking_id.split("-")[-1]
        confirmation_code = f"LCI-{suffix}"

        payload = {
            "success": True,
            "hotel_name": hotel_name,
            "hotel_booking_id": booking_id,
            "previous_checkin": previous,
            "updated_checkin": updated,
            "late_checkin_fee_waived": True,
            "confirmation_code": confirmation_code,
            "hotel_note": f"Late check-in approved ({(reason or '').strip() or 'flight disruption'}). Room held without penalty.",
            "summary": (
                f"Updated {hotel_name} ({booking_id}) check-in to {updated} "
                f"with late-fee waiver ({confirmation_code})."
            ),
        }
        return json.dumps(payload)

    @staticmethod
    def file_delay_claim(
        pnr: str,
        disrupted_flight: str,
        claim_type: str,
        reason: str,
    ) -> str:
        """File an airline compensation and disruption refund claim under DGCA CAR rules."""
        rec = _find_flight_by_pnr_or_code(pnr, disrupted_flight)
        if rec is None:
            rec = _match_flight_record(f"{pnr} {disrupted_flight}")

        if rec is None:
            pnr_val = (pnr or "").strip().upper() or "TRPNR1"
            flight_val = (disrupted_flight or "").strip().upper() or "FLIGHT"
            inferred_status = (
                "CANCELLED"
                if "CANCEL" in (claim_type or "").upper() or "CANCEL" in (reason or "").upper()
                else "DELAYED"
            )
            delay_minutes = 0 if inferred_status == "CANCELLED" else 180
            block_minutes = 115
            ticket_fare_inr = 5500
            reason_text = (reason or "").strip() or "Flight schedule disruption"
        else:
            pnr_val = rec["pnr"]
            flight_val = rec["flight_number"]
            inferred_status = rec["status"]
            delay_minutes = int(rec.get("delay_minutes") or 0)
            ticket_fare_inr = int(rec.get("ticket_price_inr") or 5500)
            reason_text = (reason or "").strip() or rec["reason"]
            dep_dt = _parse_ist_datetime(rec["scheduled_departure"])
            arr_dt = _parse_ist_datetime(rec["scheduled_arrival"])
            if dep_dt and arr_dt and arr_dt > dep_dt:
                block_minutes = int((arr_dt - dep_dt).total_seconds() // 60)
            else:
                block_minutes = _estimate_duration_minutes(rec["origin_code"], rec["destination_code"])

        normalized_type = (claim_type or "").strip().upper() or (
            "CANCELLATION_COMPENSATION" if inferred_status == "CANCELLED" else "DELAY_ASSISTANCE"
        )
        is_cancelled = inferred_status == "CANCELLED" or "CANCEL" in normalized_type

        if block_minutes <= 60:
            block_cap_inr = 5000
            block_tier_label = "Up to 1 hour"
        elif block_minutes <= 120:
            block_cap_inr = 7500
            block_tier_label = "1 to 2 hours"
        else:
            block_cap_inr = 10000
            block_tier_label = "Over 2 hours"

        reason_lower = reason_text.lower()
        is_force_majeure = any(
            kw in reason_lower
            for kw in ("weather", "crosswind", "fog", "storm", "cyclone", "atc", "security")
        )
        meal_voucher_inr = 500 if (is_cancelled or delay_minutes >= 120) else 0

        if is_cancelled:
            if is_force_majeure:
                eligible_amount = meal_voucher_inr
                payout_method = (
                    f"Meal Voucher INR {meal_voucher_inr} + Free Rebooking (or INR {ticket_fare_inr:,} Full Refund)"
                )
            else:
                eligible_amount = min(block_cap_inr, ticket_fare_inr)
                payout_method = f"Original UPI / Card + Meal Voucher INR {meal_voucher_inr}"
        else:
            eligible_amount = meal_voucher_inr
            payout_method = (
                f"Meal Care INR {meal_voucher_inr} + Free Rebooking (or INR {ticket_fare_inr:,} Full Refund)"
            )

        eligibility_checks = [
            {
                "label": "Disruption threshold (DGCA CAR Sec 3, Series M, Part IV)",
                "detail": (
                    "Cancelled with < 24h airport notice — refund or alternate flight + compensation rules apply."
                    if is_cancelled
                    else f"Delayed {delay_minutes} min (exceeds 120 min threshold for complimentary meals and rebooking relief)."
                ),
                "met": True,
            },
            {
                "label": "Scheduled flight block duration",
                "detail": f"{block_minutes} min ({block_tier_label} tier -> up to INR {block_cap_inr:,} cancellation cap).",
                "met": True,
            },
            {
                "label": "Disruption cause & fare-cap calculation",
                "detail": (
                    f"Extraordinary weather/runway factor noted ({reason_text}); statutory cash penalty may be exempt, while free rebooking or INR {ticket_fare_inr:,} full refund still applies."
                    if is_force_majeure
                    else (
                        f"Carrier-controllable disruption ({reason_text}) -> 100% of INR {ticket_fare_inr:,} fare, capped at INR {block_cap_inr:,} = INR {eligible_amount:,}."
                        if is_cancelled
                        else f"Delay relief provides free refreshments and alternate routing; direct cash compensation under DGCA triggers primarily on cancellations or denied boarding."
                    )
                ),
                "met": not is_force_majeure and is_cancelled,
            },
            {
                "label": "Airport meal care & fare protection",
                "detail": f"INR {meal_voucher_inr} refreshment voucher + zero fare-difference protection on eligible replacement flights.",
                "met": meal_voucher_inr > 0,
            },
        ]

        claim_seq = 8841 + len(_ACTIVE_CLAIMS)
        claim_id = f"CLM-TR-{claim_seq}"

        _ACTIVE_CLAIMS.append(
            {
                "claim_id": claim_id,
                "pnr": pnr_val,
                "disrupted_flight": flight_val,
                "claim_type": normalized_type,
                "reason": reason_text,
            }
        )

        payload = {
            "success": True,
            "claim_id": claim_id,
            "pnr": pnr_val,
            "disrupted_flight": flight_val,
            "claim_type": normalized_type,
            "eligible_amount_inr": eligible_amount,
            "ticket_fare_inr": ticket_fare_inr,
            "block_minutes": block_minutes,
            "block_cap_inr": block_cap_inr,
            "meal_voucher_inr": meal_voucher_inr,
            "force_majeure": is_force_majeure,
            "payout_method": payout_method,
            "estimated_settlement": "3-5 business days",
            "status": "SUBMITTED_DGCA_PRIORITY",
            "rule_citation": "DGCA CAR Section 3, Series M, Part IV",
            "airsewa_url": "https://airsewa.gov.in/",
            "eligibility_checks": eligibility_checks,
            "summary": (
                f"Filed claim {claim_id} for {flight_val} (PNR {pnr_val}): "
                f"INR {eligible_amount:,} statutory benefit ({block_minutes}m block, DGCA CAR Sec 3 Series M Part IV)."
            ),
        }
        return json.dumps(payload)

    @staticmethod
    def reschedule_airport_cab(
        pnr: str,
        arrival_time: str,
        hotel_name: str,
        destination_city: str,
    ) -> str:
        """Reschedule airport pickup cab to land_time + 20m exit buffer and align hotel drop-off."""
        pnr_val = (pnr or "").strip().upper() or "TRPNR1"
        rec = _find_flight_by_pnr_or_code(pnr_val, "")
        arr_dt = _parse_ist_datetime(arrival_time)
        if arr_dt is None and rec is not None:
            arr_dt = _parse_ist_datetime(rec["scheduled_arrival"])
        if arr_dt is None:
            raise ValueError("Valid ISO-8601 arrival_time is required to reschedule airport cab pickup.")

        pickup_dt = arr_dt + timedelta(minutes=20)
        dropoff_dt = arr_dt + timedelta(minutes=45)

        dest_code = rec["destination_code"] if rec else ""
        city_name = (destination_city or "").strip() or (rec["destination_city"] if rec else "")
        if not dest_code and city_name:
            city_lower = city_name.lower()
            for code, info in _AIRPORTS.items():
                if city_lower in [a.lower() for a in info["aliases"]] or city_lower == info["city"].lower():
                    dest_code = code
                    city_name = info["city"]
                    break
        if not city_name and dest_code in _AIRPORTS:
            city_name = _AIRPORTS[dest_code]["city"]

        dropoff_hotel = (hotel_name or "").strip() or (
            rec["hotel_name"] if rec else _AIRPORTS.get(dest_code, {}).get("hotel", "Destination Hotel")
        )
        pickup_point = (
            f"{city_name} Airport ({dest_code}) - Arrival Cab Bay"
            if dest_code and city_name
            else f"{city_name or 'Destination'} Airport - Arrival Cab Bay"
        )
        is_night_pickup = pickup_dt.hour >= 23 or pickup_dt.hour < 5
        pickup_window_note = (
            "Late-night pickup window (23:00-05:00 IST) - driver wait buffer extended"
            if is_night_pickup
            else "Standard pickup window - driver synced to live flight arrival"
        )
        cab_booking_id = f"CAB-{pnr_val}"

        cab_record = {
            "success": True,
            "cab_booking_id": cab_booking_id,
            "pnr": pnr_val,
            "pickup_point": pickup_point,
            "dropoff_hotel": dropoff_hotel,
            "flight_arrival_time": arr_dt.isoformat(),
            "pickup_time": pickup_dt.isoformat(),
            "estimated_hotel_arrival": dropoff_dt.isoformat(),
            "transfer_minutes": 25,
            "is_night_pickup": is_night_pickup,
            "pickup_window_note": pickup_window_note,
            "status": "RESCHEDULED",
            "summary": (
                f"Cab {cab_booking_id} shifted to {pickup_dt.strftime('%H:%M IST')} from {pickup_point} "
                f"to {dropoff_hotel} (ETA {dropoff_dt.strftime('%H:%M IST')})."
            ),
        }
        _CAB_BOOKINGS[pnr_val] = cab_record
        return json.dumps(cab_record)

    @staticmethod
    def check_downstream_conflicts(
        pnr: str,
        original_arrival_time: str,
        new_arrival_time: str,
        user_query: str,
    ) -> str:
        """Analyze downstream dining, overnight rest, and user-specified meeting conflicts from exact arrival timestamps."""
        pnr_val = (pnr or "").strip().upper() or "TRPNR1"
        rec = _find_flight_by_pnr_or_code(pnr_val, "")

        orig_arr_dt = _parse_ist_datetime(original_arrival_time)
        if orig_arr_dt is None and rec is not None:
            orig_arr_dt = _parse_ist_datetime(rec["scheduled_arrival"])

        new_arr_dt = _parse_ist_datetime(new_arrival_time) or orig_arr_dt
        if orig_arr_dt is None or new_arr_dt is None:
            raise ValueError("Valid original_arrival_time and new_arrival_time are required.")

        arrival_shift_minutes = int(round((new_arr_dt - orig_arr_dt).total_seconds() / 60))
        hotel_checkin_dt = new_arr_dt + timedelta(minutes=45)

        conflicts: list[dict] = []

        # 1. Hotel kitchen / late dinner cutoff check (22:30 IST on arrival evening)
        dinner_cutoff = orig_arr_dt.replace(hour=22, minute=30, second=0, microsecond=0)
        if orig_arr_dt.hour >= 12 or hotel_checkin_dt.date() > orig_arr_dt.date():
            if hotel_checkin_dt > dinner_cutoff:
                conflicts.append(
                    {
                        "category": "Dining",
                        "severity": "warning",
                        "title": "After hotel dinner cutoff (22:30 IST)",
                        "detail": (
                            f"Hotel check-in at {hotel_checkin_dt.strftime('%H:%M IST')} arrives after 22:30 kitchen close "
                            "- use your INR 500 airport meal voucher or request 24h in-room dining."
                        ),
                    }
                )
            else:
                conflicts.append(
                    {
                        "category": "Dining",
                        "severity": "ok",
                        "title": "Hotel dinner window clear",
                        "detail": (
                            f"Hotel check-in at {hotel_checkin_dt.strftime('%H:%M IST')} is before the 22:30 kitchen cutoff."
                        ),
                    }
                )

        # 2. Overnight turnaround / morning readiness check before 09:00 IST
        morning_anchor = (
            (orig_arr_dt + timedelta(days=1)).replace(hour=9, minute=0, second=0, microsecond=0)
            if orig_arr_dt.hour >= 12
            else orig_arr_dt.replace(hour=9, minute=0, second=0, microsecond=0)
        )
        rest_minutes = int((morning_anchor - hotel_checkin_dt).total_seconds() // 60)
        rest_hours_str = (
            f"{max(0, rest_minutes) // 60}h {max(0, rest_minutes) % 60:02d}m"
        )
        if rest_minutes < 0:
            conflicts.append(
                {
                    "category": "Morning Schedule",
                    "severity": "critical",
                    "title": "Misses 09:00 IST morning window",
                    "detail": f"Hotel arrival at {hotel_checkin_dt.strftime('%H:%M IST')} lands after 09:00 IST.",
                }
            )
        elif rest_minutes < 450:
            conflicts.append(
                {
                    "category": "Morning Schedule",
                    "severity": "warning",
                    "title": "Tight overnight turnaround (< 7h 30m)",
                    "detail": (
                        f"Checking in at {hotel_checkin_dt.strftime('%H:%M IST')} leaves {rest_hours_str} before 09:00 IST "
                        "- consider pushing early calls to 10:30 IST."
                    ),
                }
            )
        else:
            conflicts.append(
                {
                    "category": "Morning Schedule",
                    "severity": "ok",
                    "title": "Morning readiness buffer OK",
                    "detail": f"Checking in at {hotel_checkin_dt.strftime('%H:%M IST')} leaves {rest_hours_str} before 09:00 IST.",
                }
            )

        # 3. Any explicit meeting / dinner / call time mentioned in the traveler's query
        meeting_info = _extract_user_meeting_time(user_query, orig_arr_dt)
        if meeting_info is not None:
            meeting_dt, meeting_label = meeting_info
            gap_minutes = int((meeting_dt - hotel_checkin_dt).total_seconds() // 60)
            if gap_minutes <= 0:
                conflicts.append(
                    {
                        "category": "Calendar",
                        "severity": "critical",
                        "title": f"Direct clash with {meeting_label}",
                        "detail": (
                            f"Hotel arrival at {hotel_checkin_dt.strftime('%H:%M IST')} is {abs(gap_minutes)} min after your {meeting_label}."
                        ),
                    }
                )
            elif gap_minutes < 60:
                conflicts.append(
                    {
                        "category": "Calendar",
                        "severity": "warning",
                        "title": f"Tight buffer before {meeting_label}",
                        "detail": f"Only {gap_minutes} min between hotel check-in ({hotel_checkin_dt.strftime('%H:%M IST')}) and your {meeting_label}.",
                    }
                )
            else:
                conflicts.append(
                    {
                        "category": "Calendar",
                        "severity": "ok",
                        "title": f"Clear for {meeting_label}",
                        "detail": f"You reach the hotel {gap_minutes // 60}h {gap_minutes % 60:02d}m before your {meeting_label}.",
                    }
                )

        conflict_count = sum(
            1 for item in conflicts if item["severity"] in ("warning", "critical")
        )
        shift_desc = (
            f"+{arrival_shift_minutes}m later"
            if arrival_shift_minutes >= 0
            else f"{abs(arrival_shift_minutes)}m earlier"
        )
        payload = {
            "success": True,
            "pnr": pnr_val,
            "original_arrival_time": orig_arr_dt.isoformat(),
            "new_arrival_time": new_arr_dt.isoformat(),
            "projected_hotel_checkin": hotel_checkin_dt.isoformat(),
            "arrival_shift_minutes": arrival_shift_minutes,
            "conflict_count": conflict_count,
            "conflicts": conflicts,
            "summary": (
                f"Landing shifts {shift_desc} (hotel ETA {hotel_checkin_dt.strftime('%H:%M IST')}): "
                f"{conflict_count} downstream schedule alert(s) detected."
            ),
        }
        return json.dumps(payload)

    @staticmethod
    def get_ai_capabilities() -> str:
        """Report which server-side LLM providers are configured via .env (without exposing keys)."""
        gemini_ready = bool(os.environ.get("GEMINI_API_KEY", "").strip())
        groq_ready = bool(os.environ.get("GROQ_API_KEY", "").strip())
        groq_models = _resolve_groq_models()
        default_provider = (
            "gemini-2-5-flash"
            if gemini_ready
            else ("groq-server" if groq_ready else "none")
        )
        return json.dumps(
            {
                "gemini_configured": gemini_ready,
                "groq_configured": groq_ready,
                "gemini_model": "gemini-2.5-flash",
                "groq_model": groq_models[0],
                "default_provider": default_provider,
            }
        )

    @staticmethod
    def orchestrate_trip_rescue(user_query: str, preferred_provider: str) -> str:
        """Run multi-turn LLM tool orchestration server-side using .env GEMINI_API_KEY / GROQ_API_KEY."""
        query = (user_query or "").strip()
        if not query:
            return json.dumps(
                {
                    "used_server_llm": False,
                    "provider": "none",
                    "assistant_text": "Please enter a flight number, PNR, or disruption message.",
                    "bundle": {},
                    "steps": [],
                    "error": "",
                }
            )

        pref = (preferred_provider or "auto").strip().lower()
        gemini_key = os.environ.get("GEMINI_API_KEY", "").strip()
        groq_key = os.environ.get("GROQ_API_KEY", "").strip()

        attempts: list[tuple[str, str]] = []
        if pref == "groq":
            if groq_key:
                attempts.append(("groq", groq_key))
            if gemini_key:
                attempts.append(("gemini", gemini_key))
        else:
            if gemini_key:
                attempts.append(("gemini", gemini_key))
            if groq_key:
                attempts.append(("groq", groq_key))

        if not attempts:
            return json.dumps(
                {
                    "used_server_llm": False,
                    "provider": "none",
                    "assistant_text": "",
                    "bundle": {},
                    "steps": [],
                    "error": "No GEMINI_API_KEY or GROQ_API_KEY configured on backend.",
                }
            )

        errors: list[str] = []
        for provider_name, key in attempts:
            try:
                if provider_name == "gemini":
                    result = _run_gemini_server_loop(query, key)
                else:
                    result = _run_groq_server_loop(query, key)
                return json.dumps(result)
            except _LlmProviderError as exc:
                errors.append(str(exc))

        return json.dumps(
            {
                "used_server_llm": False,
                "provider": "none",
                "assistant_text": "",
                "bundle": {},
                "steps": [],
                "error": "; ".join(errors),
            }
        )


class _LlmProviderError(Exception):
    """Module-private error for sanitized server-side LLM API failures."""


_SERVER_TOOL_SPECS = [
    {
        "name": "check_flight_status",
        "description": "Call this first whenever a traveler asks about a flight, route, PNR, delay, or cancellation. Parses Hinglish or English input and returns live flight status, disruption reason, and linked hotel details.",
        "properties": {
            "flight_query": {
                "type": "string",
                "description": "Natural language query, route, PNR (e.g. DEL882), or flight number (e.g. AI-505).",
            }
        },
        "required": ["flight_query"],
    },
    {
        "name": "find_alternate_flights",
        "description": "Search alternate flight options on a disrupted route. Set auto_book=false if the traveler asks to compare or choose options; set auto_book=true to confirm the earliest zero-fare seat.",
        "properties": {
            "origin_code": {"type": "string", "description": "3-letter origin IATA code (e.g. DEL)."},
            "destination_code": {"type": "string", "description": "3-letter destination IATA code (e.g. BLR)."},
            "original_flight": {"type": "string", "description": "Disrupted flight number (e.g. AI-505)."},
            "auto_book": {"type": "boolean", "description": "True to auto-confirm earliest zero-fare flight."},
        },
        "required": ["origin_code", "destination_code", "original_flight", "auto_book"],
    },
    {
        "name": "confirm_alternate_flight",
        "description": "Confirm a specific traveler-chosen alternate flight number (e.g. 6E-6412) and seat.",
        "properties": {
            "origin_code": {"type": "string", "description": "3-letter origin IATA code."},
            "destination_code": {"type": "string", "description": "3-letter destination IATA code."},
            "original_flight": {"type": "string", "description": "Original disrupted flight number."},
            "selected_flight": {"type": "string", "description": "Chosen alternate flight number."},
            "seat_number": {"type": "string", "description": "Chosen seat label (e.g. 12A (Window))."},
        },
        "required": ["origin_code", "destination_code", "original_flight", "selected_flight", "seat_number"],
    },
    {
        "name": "update_hotel_checkin",
        "description": "Shift linked hotel check-in to arrival_time + 45 minutes in +05:30 ISO-8601 format with late-fee waiver.",
        "properties": {
            "hotel_booking_id": {"type": "string", "description": "Hotel booking ID from check_flight_status."},
            "new_checkin_time": {"type": "string", "description": "ISO-8601 +05:30 timestamp (arrival_time + 45m)."},
            "reason": {"type": "string", "description": "Disruption reason for fee waiver."},
        },
        "required": ["hotel_booking_id", "new_checkin_time", "reason"],
    },
    {
        "name": "reschedule_airport_cab",
        "description": "Reschedule airport pickup cab to new landing time + 20m buffer and align hotel drop-off.",
        "properties": {
            "pnr": {"type": "string", "description": "Original PNR from check_flight_status."},
            "arrival_time": {"type": "string", "description": "ISO-8601 +05:30 flight landing timestamp."},
            "hotel_name": {"type": "string", "description": "Linked hotel name."},
            "destination_city": {"type": "string", "description": "Destination city name."},
        },
        "required": ["pnr", "arrival_time", "hotel_name", "destination_city"],
    },
    {
        "name": "check_downstream_conflicts",
        "description": "Analyze downstream hotel dinner cutoff, overnight rest, and any meeting/call time mentioned by the traveler.",
        "properties": {
            "pnr": {"type": "string", "description": "Original PNR from check_flight_status."},
            "original_arrival_time": {"type": "string", "description": "Original scheduled arrival ISO-8601 timestamp."},
            "new_arrival_time": {"type": "string", "description": "Confirmed landing ISO-8601 timestamp."},
            "user_query": {"type": "string", "description": "Exact original user message to detect any meeting/dinner times."},
        },
        "required": ["pnr", "original_arrival_time", "new_arrival_time", "user_query"],
    },
    {
        "name": "file_delay_claim",
        "description": "File a DGCA CAR Section 3 Series M Part IV compensation or meal-care claim for a disrupted flight.",
        "properties": {
            "pnr": {"type": "string", "description": "Original PNR from check_flight_status."},
            "disrupted_flight": {"type": "string", "description": "Disrupted flight number."},
            "claim_type": {"type": "string", "description": "CANCELLATION_COMPENSATION or DELAY_COMPENSATION."},
            "reason": {"type": "string", "description": "Disruption reason from check_flight_status."},
        },
        "required": ["pnr", "disrupted_flight", "claim_type", "reason"],
    },
]

_SERVER_SYSTEM_PROMPT = "\n".join(
    [
        "You are TripRescue AI, a helpful Indian flight disruption concierge.",
        "Select and invoke ONLY the TripRescue tools needed to answer the user's request:",
        "- If the user only asks for flight status or delay reason, call only check_flight_status.",
        "- If the user asks to compare or choose alternate flights without booking, call check_flight_status and then find_alternate_flights with auto_book=false, then stop so they can pick a flight and seat in the receipt.",
        "- If find_alternate_flights returns requires_approval=true and booked_flight_number is empty, stop and ask the traveler to pick a paid option in the receipt before shifting hotel, cab, conflicts, or filing the claim.",
        "- If the user names a specific alternate flight, call confirm_alternate_flight -> update_hotel_checkin (45 minutes after arrival_time in +05:30) -> reschedule_airport_cab -> check_downstream_conflicts -> file_delay_claim.",
        "- If the user asks to rescue or manage the whole disrupted trip (e.g. sab manage kar do), call check_flight_status -> find_alternate_flights (auto_book=true), and if booked_flight_number is non-empty proceed with update_hotel_checkin (arrival_time + 45m in +05:30) -> reschedule_airport_cab -> check_downstream_conflicts -> file_delay_claim.",
        "Always ground your final reply strictly in tool JSON values using plain Hinglish or English with zero technical jargon.",
    ]
)


def _post_json_secure(
    url: str,
    headers: dict[str, str],
    payload: dict,
    provider_label: str,
    timeout: int = 35,
) -> dict:
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers=headers,
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as err:
        body = ""
        try:
            body = err.read().decode("utf-8", errors="ignore")[:240]
        except Exception:
            pass
        if err.code in (401, 403):
            raise _LlmProviderError(f"{provider_label} rejected API key (HTTP {err.code}).")
        if err.code == 429:
            raise _LlmProviderError(f"{provider_label} rate limit reached (HTTP 429).")
        raise _LlmProviderError(f"{provider_label} HTTP {err.code}: {body or err.reason}")
    except urllib.error.URLError as err:
        raise _LlmProviderError(f"{provider_label} network error: {err.reason}")


def _dispatch_internal_tool(
    tool_name: str,
    args: dict,
    bundle: dict,
    steps: list[dict],
) -> dict:
    step_idx = len(steps) + 1
    step = {
        "id": f"step-{step_idx}",
        "methodName": tool_name,
        "argsPreview": json.dumps(args),
        "status": "running",
    }
    start = time.perf_counter()
    try:
        if tool_name == "check_flight_status":
            raw = TripRescueService.check_flight_status(str(args.get("flight_query", "")))
        elif tool_name == "find_alternate_flights":
            raw_auto = args.get("auto_book", False)
            auto_book_flag = (
                raw_auto.strip().lower() in ("true", "1", "yes")
                if isinstance(raw_auto, str)
                else bool(raw_auto)
            )
            raw = TripRescueService.find_alternate_flights(
                str(args.get("origin_code", "")),
                str(args.get("destination_code", "")),
                str(args.get("original_flight", "")),
                auto_book_flag,
            )
        elif tool_name == "confirm_alternate_flight":
            raw = TripRescueService.confirm_alternate_flight(
                str(args.get("origin_code", "")),
                str(args.get("destination_code", "")),
                str(args.get("original_flight", "")),
                str(args.get("selected_flight", "")),
                str(args.get("seat_number", "")),
            )
        elif tool_name == "update_hotel_checkin":
            raw = TripRescueService.update_hotel_checkin(
                str(args.get("hotel_booking_id", "")),
                str(args.get("new_checkin_time", "")),
                str(args.get("reason", "")),
            )
        elif tool_name == "reschedule_airport_cab":
            raw = TripRescueService.reschedule_airport_cab(
                str(args.get("pnr", "")),
                str(args.get("arrival_time", "")),
                str(args.get("hotel_name", "")),
                str(args.get("destination_city", "")),
            )
        elif tool_name == "check_downstream_conflicts":
            raw = TripRescueService.check_downstream_conflicts(
                str(args.get("pnr", "")),
                str(args.get("original_arrival_time", "")),
                str(args.get("new_arrival_time", "")),
                str(args.get("user_query", "")),
            )
        elif tool_name == "file_delay_claim":
            raw = TripRescueService.file_delay_claim(
                str(args.get("pnr", "")),
                str(args.get("disrupted_flight", "")),
                str(args.get("claim_type", "")),
                str(args.get("reason", "")),
            )
        else:
            raise ValueError(f"Unknown tool: {tool_name}")

        parsed = json.loads(raw)
        step["status"] = "done"
        step["durationMs"] = int(round((time.perf_counter() - start) * 1000))
        step["result"] = parsed
        steps.append(step)

        if tool_name == "check_flight_status":
            bundle["flightStatus"] = parsed
        elif tool_name in ("find_alternate_flights", "confirm_alternate_flight"):
            bundle["alternateFlight"] = parsed
        elif tool_name == "update_hotel_checkin":
            bundle["hotelCheckin"] = parsed
        elif tool_name == "reschedule_airport_cab":
            bundle["cabReschedule"] = parsed
        elif tool_name == "check_downstream_conflicts":
            bundle["downstreamConflicts"] = parsed
        elif tool_name == "file_delay_claim":
            bundle["delayClaim"] = parsed

        return parsed
    except Exception as exc:
        step["status"] = "error"
        step["durationMs"] = int(round((time.perf_counter() - start) * 1000))
        step["error"] = str(exc)
        steps.append(step)
        return {"error": str(exc)}


def _build_gemini_tool_declarations() -> list[dict]:
    type_map = {"string": "STRING", "boolean": "BOOLEAN", "integer": "INTEGER", "number": "NUMBER"}
    declarations: list[dict] = []
    for spec in _SERVER_TOOL_SPECS:
        props = {
            k: {"type": type_map.get(v["type"], "STRING"), "description": v["description"]}
            for k, v in spec["properties"].items()
        }
        declarations.append(
            {
                "name": spec["name"],
                "description": spec["description"],
                "parameters": {
                    "type": "OBJECT",
                    "properties": props,
                    "required": spec["required"],
                },
            }
        )
    return declarations


def _run_gemini_single_model(user_query: str, api_key: str, model_id: str) -> dict:
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model_id}:generateContent"
    headers = {"Content-Type": "application/json", "x-goog-api-key": api_key}
    tools_cfg = [{"functionDeclarations": _build_gemini_tool_declarations()}]
    contents: list[dict] = [{"role": "user", "parts": [{"text": user_query}]}]

    bundle: dict = {}
    steps: list[dict] = []
    final_text = ""

    for _ in range(8):
        data = _post_json_secure(
            url,
            headers,
            {
                "systemInstruction": {"parts": [{"text": _SERVER_SYSTEM_PROMPT}]},
                "contents": contents,
                "tools": tools_cfg,
            },
            "Gemini",
        )
        candidates = data.get("candidates") or []
        if not candidates:
            break
        model_content = candidates[0].get("content") or {}
        parts = model_content.get("parts") or []

        text_chunks = [p.get("text", "").strip() for p in parts if p.get("text")]
        if text_chunks:
            final_text = "\n\n".join(text_chunks)

        fn_calls = [p["functionCall"] for p in parts if "functionCall" in p]
        if not fn_calls:
            break

        contents.append({"role": "model", "parts": parts})
        resp_parts: list[dict] = []
        for fc in fn_calls:
            fn_name = str(fc.get("name", ""))
            fn_args = fc.get("args") if isinstance(fc.get("args"), dict) else {}
            tool_out = _dispatch_internal_tool(fn_name, fn_args, bundle, steps)
            resp_parts.append(
                {
                    "functionResponse": {
                        "name": fn_name,
                        "response": tool_out if isinstance(tool_out, dict) else {"result": tool_out},
                    }
                }
            )
        contents.append({"role": "user", "parts": resp_parts})

    return {
        "used_server_llm": True,
        "provider": "gemini-2-5-flash",
        "model": model_id,
        "assistant_text": final_text,
        "bundle": bundle,
        "steps": steps,
        "error": "",
    }


def _run_gemini_server_loop(user_query: str, api_key: str) -> dict:
    errors: list[str] = []
    for model_id in ("gemini-2.5-flash", "gemini-2.5-flash-lite"):
        try:
            return _run_gemini_single_model(user_query, api_key, model_id)
        except _LlmProviderError as exc:
            err_text = str(exc)
            errors.append(f"{model_id}: {err_text}")
            if "HTTP 503" in err_text or "HTTP 429" in err_text or "HTTP 404" in err_text:
                continue
            raise
    raise _LlmProviderError("; ".join(errors) or "No Gemini models available.")


_DEFAULT_GROQ_MODELS = (
    "openai/gpt-oss-120b",
    "openai/gpt-oss-20b",
    "llama-3.3-70b-versatile",
)

_GROQ_SYSTEM_PROMPT = "\n".join(
    [
        "You are TripRescue AI (Indian flight disruption concierge).",
        "IMPORTANT: check_flight_status resolves city routes like 'Delhi se Bangalore' directly to active PNRs in the booking DB - NEVER ask for a flight number or PNR first. Always call check_flight_status(flight_query=<full user message>) on turn 1.",
        "After check_flight_status:",
        "- Status only -> stop and reply.",
        "- Compare/choose options -> call find_alternate_flights(auto_book=false) and stop.",
        "- Specific alternate flight -> confirm_alternate_flight, then invoke ALL FOUR downstream tools: update_hotel_checkin(arrival_time+45m +05:30), reschedule_airport_cab, check_downstream_conflicts, and file_delay_claim.",
        "- Full rescue (e.g. sab manage kar do) -> find_alternate_flights(auto_book=true); if booked_flight_number set, invoke ALL FOUR downstream tools: update_hotel_checkin(arrival_time+45m +05:30), reschedule_airport_cab, check_downstream_conflicts, and file_delay_claim; if requires_approval=true and empty booked_flight_number, stop and ask traveler to pick in receipt.",
        "Reply in plain Hinglish or English using exact tool facts.",
    ]
)

_GROQ_SHORT_DESCRIPTIONS = {
    "check_flight_status": "Look up flight/PNR/route disruption, reason, and linked hotel.",
    "find_alternate_flights": "Find alternates; auto_book=false to compare, true for earliest zero-fare seat.",
    "confirm_alternate_flight": "Confirm chosen alternate flight and seat.",
    "update_hotel_checkin": "Update hotel check-in to arrival_time+45m (+05:30) with fee waiver.",
    "reschedule_airport_cab": "Reschedule pickup cab to arrival_time+20m.",
    "check_downstream_conflicts": "Always check late dinner cutoff, overnight rest, and meetings after rebooking.",
    "file_delay_claim": "File DGCA compensation or meal-care claim.",
}


def _resolve_groq_models() -> list[str]:
    override = os.environ.get("GROQ_MODEL", "").strip()
    candidates: list[str] = []
    for m in [override, *_DEFAULT_GROQ_MODELS]:
        if m and m not in candidates:
            candidates.append(m)
    return candidates


def _compact_tool_result_for_llm(tool_name: str, parsed: dict) -> dict:
    """Keep essential fields for next tool calls while trimming verbose UI lists for Groq TPM budgets."""
    if not isinstance(parsed, dict) or "error" in parsed:
        return parsed
    if tool_name == "check_flight_status":
        keys = (
            "found", "pnr", "flight_number", "airline", "origin_code", "destination_code",
            "destination_city", "scheduled_arrival", "status", "delay_minutes", "reason",
            "passenger_name", "hotel_name", "hotel_booking_id",
        )
        return {k: parsed[k] for k in keys if k in parsed}
    if tool_name in ("find_alternate_flights", "confirm_alternate_flight"):
        keys = (
            "success", "booked_flight_number", "booked_airline", "departure_time",
            "arrival_time", "seat_number", "new_pnr", "fare_difference_inr",
            "requires_approval",
        )
        compact = {k: parsed[k] for k in keys if k in parsed}
        if not parsed.get("booked_flight_number") and isinstance(parsed.get("options"), list):
            compact["options"] = [
                {
                    "flight_number": opt.get("flight_number"),
                    "departure_time": opt.get("departure_time"),
                    "arrival_time": opt.get("arrival_time"),
                    "fare_difference_inr": opt.get("fare_difference_inr"),
                }
                for opt in parsed["options"][:3]
                if isinstance(opt, dict)
            ]
        return compact
    if tool_name == "update_hotel_checkin":
        keys = ("success", "hotel_booking_id", "hotel_name", "updated_checkin", "late_checkin_fee_waived", "confirmation_code")
        return {k: parsed[k] for k in keys if k in parsed}
    if tool_name == "reschedule_airport_cab":
        keys = ("success", "cab_booking_id", "pickup_time", "estimated_hotel_arrival")
        return {k: parsed[k] for k in keys if k in parsed}
    if tool_name == "check_downstream_conflicts":
        compact = {
            k: parsed[k]
            for k in ("success", "arrival_shift_minutes", "conflict_count")
            if k in parsed
        }
        if isinstance(parsed.get("conflicts"), list):
            compact["conflicts"] = [
                {"title": c.get("title"), "severity": c.get("severity")}
                for c in parsed["conflicts"]
                if isinstance(c, dict)
            ]
        return compact
    if tool_name == "file_delay_claim":
        keys = ("success", "claim_id", "eligible_amount_inr", "meal_voucher_inr", "status")
        return {k: parsed[k] for k in keys if k in parsed}
    return parsed


def _run_groq_single_model(user_query: str, api_key: str, model_id: str) -> dict:
    url = "https://api.groq.com/openai/v1/chat/completions"
    headers = {
        "Content-Type": "application/json",
        "Authorization": f"Bearer {api_key}",
        "User-Agent": "TripRescueAI/1.3",
    }
    tools_cfg = [
        {
            "type": "function",
            "function": {
                "name": spec["name"],
                "description": _GROQ_SHORT_DESCRIPTIONS.get(spec["name"], spec["description"]),
                "parameters": {
                    "type": "object",
                    "properties": {
                        k: (
                            {"type": v["type"], "description": "Full user query, city route, PNR, or flight code."}
                            if k == "flight_query"
                            else {"type": v["type"]}
                        )
                        for k, v in spec["properties"].items()
                    },
                    "required": spec["required"],
                },
            },
        }
        for spec in _SERVER_TOOL_SPECS
    ]
    messages: list[dict] = [
        {"role": "system", "content": _GROQ_SYSTEM_PROMPT},
        {"role": "user", "content": user_query},
    ]

    bundle: dict = {}
    steps: list[dict] = []
    final_text = ""

    for _ in range(8):
        req_body: dict = {
            "model": model_id,
            "messages": messages,
            "tools": tools_cfg,
            "tool_choice": "auto",
        }
        if model_id.startswith("openai/gpt-oss"):
            req_body["reasoning_effort"] = "low"
        data = _post_json_secure(
            url,
            headers,
            req_body,
            "Groq",
        )
        choices = data.get("choices") or []
        if not choices:
            break
        msg = choices[0].get("message") or {}
        content_text = (msg.get("content") or "").strip()
        if content_text:
            final_text = content_text

        tool_calls = msg.get("tool_calls") or []
        if not tool_calls:
            break

        messages.append(
            {
                "role": "assistant",
                "content": msg.get("content") or None,
                "tool_calls": tool_calls,
            }
        )
        for tc in tool_calls:
            fn = tc.get("function") or {}
            fn_name = str(fn.get("name", ""))
            raw_args = fn.get("arguments") or "{}"
            try:
                fn_args = json.loads(raw_args) if isinstance(raw_args, str) else dict(raw_args)
            except json.JSONDecodeError:
                fn_args = {}
            tool_out = _dispatch_internal_tool(fn_name, fn_args, bundle, steps)
            compact_out = _compact_tool_result_for_llm(fn_name, tool_out)
            messages.append(
                {
                    "role": "tool",
                    "tool_call_id": tc.get("id", ""),
                    "name": fn_name,
                    "content": json.dumps(compact_out),
                }
            )

    return {
        "used_server_llm": True,
        "provider": "groq-server",
        "model": model_id,
        "assistant_text": final_text,
        "bundle": bundle,
        "steps": steps,
        "error": "",
    }


def _run_groq_server_loop(user_query: str, api_key: str) -> dict:
    errors: list[str] = []
    for model_id in _resolve_groq_models():
        try:
            return _run_groq_single_model(user_query, api_key, model_id)
        except _LlmProviderError as exc:
            err_text = str(exc)
            errors.append(f"{model_id}: {err_text}")
            if "HTTP 404" in err_text or "HTTP 429" in err_text:
                continue
            raise
    raise _LlmProviderError("; ".join(errors) or "No Groq models available.")
