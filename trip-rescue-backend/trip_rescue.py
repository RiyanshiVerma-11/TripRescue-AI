import json


_FLIGHT_CATALOG = [
    {
        "aliases": [
            "del",
            "delhi",
            "blr",
            "bangalore",
            "bengaluru",
            "ai-505",
            "ai505",
            "del882",
        ],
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
        "aliases": ["bom", "mumbai", "goi", "goa", "6e-419", "6e419", "bom314"],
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
        "aliases": ["hyd", "hyderabad", "ccu", "kolkata", "uk-877", "uk877", "hyd501"],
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


def _match_flight_record(flight_query: str) -> dict:
    """Match a natural-language route, PNR, or flight code to a known booking."""
    query = (flight_query or "").strip().lower()
    if not query:
        return _FLIGHT_CATALOG[0]

    best_record = _FLIGHT_CATALOG[0]
    best_score = -1

    for record in _FLIGHT_CATALOG:
        score = sum(1 for alias in record["aliases"] if alias in query)
        if score > best_score:
            best_score = score
            best_record = record

    return best_record


def _find_hotel_record(hotel_booking_id: str) -> dict:
    """Resolve a hotel booking ID to its flight/hotel context."""
    target = (hotel_booking_id or "").strip().upper()
    for record in _FLIGHT_CATALOG:
        if record["hotel_booking_id"].upper() == target:
            return record
    return _FLIGHT_CATALOG[0]


def _find_flight_by_pnr_or_code(pnr: str, disrupted_flight: str) -> dict:
    """Resolve a disrupted flight record by PNR or flight number."""
    pnr_norm = (pnr or "").strip().upper()
    code_norm = (disrupted_flight or "").strip().upper()
    for record in _FLIGHT_CATALOG:
        if record["pnr"].upper() == pnr_norm or record["flight_number"].upper() == code_norm:
            return record
    return _FLIGHT_CATALOG[0]


class TripRescueService:
    """Stateless-facade TripRescue AI backend exposed via Graftcode and MCP."""

    @staticmethod
    def check_flight_status(flight_query: str) -> str:
        """Check live disruption status and linked hotel reservation for a flight query."""
        rec = _match_flight_record(flight_query)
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
        """Search alternate flights for a disrupted route and optionally confirm rebooking."""
        route_key = (origin_code.strip().upper(), destination_code.strip().upper())
        options = _ALTERNATE_OPTIONS_BY_ROUTE.get(
            route_key,
            _ALTERNATE_OPTIONS_BY_ROUTE[("DEL", "BLR")],
        )

        chosen = options[0]
        new_pnr = f"TR{route_key[0]}{chosen['flight_number'].replace('-', '')[-3:]}"
        if auto_book:
            _BOOKED_FLIGHTS[original_flight.strip().upper()] = chosen["flight_number"]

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
                f"{action_label} {chosen['airline']} {chosen['flight_number']} "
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
        booking_id = rec["hotel_booking_id"]
        previous = _HOTEL_UPDATES.get(booking_id, rec["original_checkin"])
        updated = new_checkin_time.strip() or "2026-12-16T00:30:00+05:30"
        _HOTEL_UPDATES[booking_id] = updated
        confirmation_code = f"LCI-{booking_id.split('-')[-1]}"

        payload = {
            "success": True,
            "hotel_name": rec["hotel_name"],
            "hotel_booking_id": booking_id,
            "previous_checkin": previous,
            "updated_checkin": updated,
            "late_checkin_fee_waived": True,
            "confirmation_code": confirmation_code,
            "hotel_note": f"Late check-in approved ({reason.strip() or 'flight disruption'}). Room held without penalty.",
            "summary": (
                f"Updated {rec['hotel_name']} ({booking_id}) check-in to {updated} "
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
        normalized_type = (claim_type or "").strip().upper() or (
            "CANCELLATION_COMPENSATION" if rec["status"] == "CANCELLED" else "DELAY_COMPENSATION"
        )
        eligible_amount = 7500 if rec["status"] == "CANCELLED" else 4000
        claim_seq = 8841 + len(_ACTIVE_CLAIMS)
        claim_id = f"CLM-TR-{claim_seq}"

        _ACTIVE_CLAIMS.append(
            {
                "claim_id": claim_id,
                "pnr": rec["pnr"],
                "disrupted_flight": rec["flight_number"],
                "claim_type": normalized_type,
                "reason": reason,
            }
        )

        payload = {
            "success": True,
            "claim_id": claim_id,
            "pnr": rec["pnr"],
            "disrupted_flight": rec["flight_number"],
            "claim_type": normalized_type,
            "eligible_amount_inr": eligible_amount,
            "payout_method": "Original UPI / Card + Meal Voucher INR 500",
            "estimated_settlement": "3-5 business days",
            "status": "SUBMITTED_DGCA_PRIORITY",
            "summary": (
                f"Filed claim {claim_id} for {rec['flight_number']} (PNR {rec['pnr']}): "
                f"INR {eligible_amount} eligible compensation submitted."
            ),
        }
        return json.dumps(payload)
