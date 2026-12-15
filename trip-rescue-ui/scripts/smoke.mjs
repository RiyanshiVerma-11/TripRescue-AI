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
    true
  );
  const alt = JSON.parse(altRaw);
  console.log("2. findAlternateFlights:", alt.booked_flight_number, alt.new_pnr);

  const hotelRaw = await TripRescueService.updateHotelCheckin(
    status.hotel_booking_id,
    "2026-12-16T00:15:00+05:30",
    "AI-505 cancelled"
  );
  const hotel = JSON.parse(hotelRaw);
  console.log("3. updateHotelCheckin:", hotel.hotel_booking_id, hotel.confirmation_code);

  const claimRaw = await TripRescueService.fileDelayClaim(
    status.pnr,
    status.flight_number,
    "CANCELLATION_COMPENSATION",
    status.reason
  );
  const claim = JSON.parse(claimRaw);
  console.log("4. fileDelayClaim:", claim.claim_id, claim.eligible_amount_inr);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
