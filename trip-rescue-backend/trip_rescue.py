from datetime import datetime, timedelta, timezone
import hashlib
import json
import math
import re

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
        },
    ],
}

_ACTIVE_CLAIMS: list[dict] = []
_HOTEL_UPDATES: dict[str, str] = {}
_BOOKED_FLIGHTS: dict[str, str] = {}
_DYNAMIC_RECORDS: dict[str, dict] = {}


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
            }
        )
    return options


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
        """Search alternate flights for any disrupted route and optionally confirm protected rebooking."""
        orig = (origin_code or "").strip().upper() or "DEL"
        dest = (destination_code or "").strip().upper() or "BLR"
        options = _generate_alternate_options(orig, dest, original_flight or "")

        chosen = options[0]
        new_pnr = f"TR{orig}{chosen['flight_number'].replace('-', '')[-3:]}"
        if auto_book:
            _BOOKED_FLIGHTS[(original_flight or "").strip().upper()] = chosen["flight_number"]

        action_label = "Booked" if auto_book else "Found"
        payload = {
            "success": True,
            "booked_flight_number": chosen["flight_number"] if auto_book else "",
            "booked_airline": chosen["airline"] if auto_book else "",
            "departure_time": chosen["departure_time"],
            "arrival_time": chosen["arrival_time"],
            "seat_number": "12A (Window)" if auto_book else "",
            "new_pnr": new_pnr if auto_book else "",
            "fare_difference_inr": chosen["fare_difference_inr"],
            "options": options,
            "summary": (
                f"{action_label} {chosen['airline']} {chosen['flight_number']} ({orig}->{dest}) "
                f"departing {chosen['departure_time']}, arriving {chosen['arrival_time']} "
                f"(fare difference INR {chosen['fare_difference_inr']})."
            ),
        }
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
        """File an airline compensation and disruption refund claim under DGCA rules."""
        rec = _find_flight_by_pnr_or_code(pnr, disrupted_flight)
        if rec is None:
            pnr_val = (pnr or "").strip().upper() or "TRPNR1"
            flight_val = (disrupted_flight or "").strip().upper() or "FLIGHT"
            inferred_status = (
                "CANCELLED"
                if "CANCEL" in (claim_type or "").upper() or "CANCEL" in (reason or "").upper()
                else "DELAYED"
            )
        else:
            pnr_val = rec["pnr"]
            flight_val = rec["flight_number"]
            inferred_status = rec["status"]

        normalized_type = (claim_type or "").strip().upper() or (
            "CANCELLATION_COMPENSATION" if inferred_status == "CANCELLED" else "DELAY_COMPENSATION"
        )
        eligible_amount = 7500 if inferred_status == "CANCELLED" or "CANCEL" in normalized_type else 4000
        claim_seq = 8841 + len(_ACTIVE_CLAIMS)
        claim_id = f"CLM-TR-{claim_seq}"

        _ACTIVE_CLAIMS.append(
            {
                "claim_id": claim_id,
                "pnr": pnr_val,
                "disrupted_flight": flight_val,
                "claim_type": normalized_type,
                "reason": reason,
            }
        )

        payload = {
            "success": True,
            "claim_id": claim_id,
            "pnr": pnr_val,
            "disrupted_flight": flight_val,
            "claim_type": normalized_type,
            "eligible_amount_inr": eligible_amount,
            "payout_method": "Original UPI / Card + Meal Voucher INR 500",
            "estimated_settlement": "3-5 business days",
            "status": "SUBMITTED_DGCA_PRIORITY",
            "summary": (
                f"Filed claim {claim_id} for {flight_val} (PNR {pnr_val}): "
                f"INR {eligible_amount} eligible compensation submitted."
            ),
        }
        return json.dumps(payload)
