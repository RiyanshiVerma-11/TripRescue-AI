import { GraftConfig, TripRescueService } from "@graft/pypi-trip-rescue-service";

GraftConfig.host = process.env.GRAFT_HOST ?? "ws://localhost/ws";
GraftConfig.stateless = true;

async function main() {
  const statusRaw = await TripRescueService.checkFlightStatus(
    "Meri Delhi se Bangalore wali flight cancel ho gayi"
  );
  const status = JSON.parse(statusRaw);
  console.log("1. checkFlightStatus:", status.flight_number, status.status);

  const altRaw = await TripRescueService.findAlternateFlights(
    status.origin_code,
    status.destination_code,
    status.flight_number,
    false
  );
  const alt = JSON.parse(altRaw);
  console.log("2. findAlternateFlights (compare):", alt.options.length, "options");

  const confirmRaw = await TripRescueService.confirmAlternateFlight(
    status.origin_code,
    status.destination_code,
    status.flight_number,
    "6E-6412",
    "8C (Aisle)"
  );
  const confirmed = JSON.parse(confirmRaw);
  console.log("2b. confirmAlternateFlight:", confirmed.booked_flight_number, confirmed.seat_number, confirmed.new_pnr);

  const hotelRaw = await TripRescueService.updateHotelCheckin(
    status.hotel_booking_id,
    "2026-12-16T00:55:00+05:30",
    "Rebooked on 6E-6412 (AI-505 CANCELLED)"
  );
  const hotel = JSON.parse(hotelRaw);
  console.log("3. updateHotelCheckin:", hotel.hotel_booking_id, hotel.confirmation_code);

  const cabRaw = await TripRescueService.rescheduleAirportCab(
    status.pnr,
    confirmed.arrival_time,
    status.hotel_name,
    status.destination_city
  );
  const cab = JSON.parse(cabRaw);
  console.log("4. rescheduleAirportCab:", cab.cab_booking_id, cab.pickup_time);

  const conflictRaw = await TripRescueService.checkDownstreamConflicts(
    status.pnr,
    status.scheduled_arrival,
    confirmed.arrival_time,
    "Meri flight cancel ho gayi and I have a 10pm meeting"
  );
  const conflicts = JSON.parse(conflictRaw);
  console.log("5. checkDownstreamConflicts:", conflicts.arrival_shift_minutes, "m shift,", conflicts.conflict_count, "alerts");

  const claimRaw = await TripRescueService.fileDelayClaim(
    status.pnr,
    status.flight_number,
    "CANCELLATION_COMPENSATION",
    status.reason
  );
  const claim = JSON.parse(claimRaw);
  console.log("6. fileDelayClaim:", claim.claim_id, claim.eligible_amount_inr, "checks:", claim.eligibility_checks?.length ?? 0);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
