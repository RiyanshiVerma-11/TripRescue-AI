import { GraftConfig, TripRescueService } from "@graft/pypi-trip-rescue-service";

export type TransportMode = "graft-ws" | "mcp-http";

export interface FlightStatusPayload {
  found: boolean;
  pnr: string;
  flight_number: string;
  airline: string;
  origin_code: string;
  origin_city: string;
  destination_code: string;
  destination_city: string;
  scheduled_departure: string;
  scheduled_arrival: string;
  status: string;
  delay_minutes: number;
  reason: string;
  passenger_name: string;
  hotel_name: string;
  hotel_booking_id: string;
  original_checkin: string;
  ticket_price_inr: number;
  summary: string;
}

export interface FlightOptionPayload {
  flight_number: string;
  airline: string;
  departure_time: string;
  arrival_time: string;
  duration_minutes: number;
  seats_left: number;
  fare_difference_inr: number;
  cabin_class: string;
}

export interface AlternateFlightPayload {
  success: boolean;
  booked_flight_number: string;
  booked_airline: string;
  departure_time: string;
  arrival_time: string;
  seat_number: string;
  new_pnr: string;
  fare_difference_inr: number;
  options: FlightOptionPayload[];
  summary: string;
}

export interface HotelCheckinPayload {
  success: boolean;
  hotel_name: string;
  hotel_booking_id: string;
  previous_checkin: string;
  updated_checkin: string;
  late_checkin_fee_waived: boolean;
  confirmation_code: string;
  hotel_note: string;
  summary: string;
}

export interface DelayClaimPayload {
  success: boolean;
  claim_id: string;
  pnr: string;
  disrupted_flight: string;
  claim_type: string;
  eligible_amount_inr: number;
  payout_method: string;
  estimated_settlement: string;
  status: string;
  summary: string;
}

export interface TraceStep {
  id: string;
  methodName: string;
  argsPreview: string;
  status: "pending" | "running" | "done" | "error";
  durationMs?: number;
  result?: unknown;
  error?: string;
}

export interface RecoveryBundle {
  flightStatus: FlightStatusPayload;
  alternateFlight?: AlternateFlightPayload;
  hotelCheckin?: HotelCheckinPayload;
  delayClaim?: DelayClaimPayload;
  transportMode: TransportMode;
}

const GRAFT_WS_URL =
  import.meta.env.VITE_GRAFT_WS_URL ?? "ws://localhost/ws";
const GRAFT_MCP_URL =
  import.meta.env.VITE_GRAFT_MCP_URL ?? "http://localhost:80/mcp";

GraftConfig.host = GRAFT_WS_URL;
GraftConfig.stateless = true;

let mcpSessionId: string | null = null;

/** Unwrap double-encoded JSON returned in MCP text content when needed. */
function parseBackendJson<T>(raw: unknown): T {
  let value = raw;
  for (let i = 0; i < 2; i++) {
    if (typeof value === "string") {
      value = JSON.parse(value);
    }
  }
  return value as T;
}

/** Initialize a stateful Streamable HTTP MCP session against Graftcode Gateway. */
async function ensureMcpSession(): Promise<string> {
  if (mcpSessionId) return mcpSessionId;

  const res = await fetch(GRAFT_MCP_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: Date.now(),
      method: "initialize",
      params: {
        protocolVersion: "2025-03-26",
        capabilities: {},
        clientInfo: { name: "trip-rescue-ui", version: "1.0.0" },
      },
    }),
  });

  if (!res.ok) {
    throw new Error(`MCP initialize failed with HTTP ${res.status}`);
  }

  const sid = res.headers.get("mcp-session-id");
  if (!sid) {
    throw new Error("MCP server did not return an Mcp-Session-Id header");
  }
  mcpSessionId = sid;
  return sid;
}

/** Execute one MCP tool over HTTP POST /mcp, re-initializing if the session expired. */
async function callMcpTool<T>(
  toolName: string,
  args: Record<string, unknown>
): Promise<T> {
  const invoke = async (sid: string) =>
    fetch(GRAFT_MCP_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        "Mcp-Session-Id": sid,
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: Date.now(),
        method: "tools/call",
        params: { name: toolName, arguments: args },
      }),
    });

  let sid = await ensureMcpSession();
  let res = await invoke(sid);
  if (res.status === 404 || res.status === 400) {
    mcpSessionId = null;
    sid = await ensureMcpSession();
    res = await invoke(sid);
  }
  if (!res.ok) {
    throw new Error(`MCP tool ${toolName} failed with HTTP ${res.status}`);
  }

  const payload = await res.json();
  if (payload.error) {
    throw new Error(payload.error.message || `MCP error calling ${toolName}`);
  }

  const rawValue =
    payload.result?.structuredContent?.value ??
    payload.result?.content?.[0]?.text;
  return parseBackendJson<T>(rawValue);
}

/** Add 45 minutes to an ISO-8601 +05:30 timestamp for hotel arrival transfer. */
function computeCheckinWindow(arrivalIso: string): string {
  const parsed = new Date(arrivalIso);
  if (Number.isNaN(parsed.getTime())) {
    return "2026-12-16T00:15:00+05:30";
  }
  const shiftedMs = parsed.getTime() + 45 * 60 * 1000;
  const istOffsetMs = 5.5 * 60 * 60 * 1000;
  const ist = new Date(shiftedMs + istOffsetMs);
  return ist.toISOString().replace("Z", "+05:30").slice(0, 19) + "+05:30";
}

/** Invoke a backend operation through either Graftcode WebSocket or MCP HTTP. */
async function invokeOperation<T>(
  mode: TransportMode,
  mcpName: string,
  mcpArgs: Record<string, unknown>,
  graftCall: () => Promise<string>
): Promise<T> {
  if (mode === "mcp-http") {
    return callMcpTool<T>(mcpName, mcpArgs);
  }
  const raw = await graftCall();
  return parseBackendJson<T>(raw);
}

/** Check whether the gateway HTTP status route responds OK. */
export async function checkGatewayHealth(): Promise<boolean> {
  try {
    const res = await fetch(GRAFT_MCP_URL.replace(/\/mcp$/, "/status"));
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Chain the 4 TripRescue backend methods to resolve a flight disruption request.
 * Reports per-step execution updates so the UI displays live orchestration progress.
 */
export async function runTripRescueChain(
  userQuery: string,
  mode: TransportMode,
  onTraceUpdate: (steps: TraceStep[]) => void
): Promise<RecoveryBundle> {
  const steps: TraceStep[] = [
    {
      id: "step-1",
      methodName: "check_flight_status",
      argsPreview: JSON.stringify({ flight_query: userQuery }),
      status: "pending",
    },
    {
      id: "step-2",
      methodName: "find_alternate_flights",
      argsPreview: "Waiting for flight status...",
      status: "pending",
    },
    {
      id: "step-3",
      methodName: "update_hotel_checkin",
      argsPreview: "Waiting for alternate arrival time...",
      status: "pending",
    },
    {
      id: "step-4",
      methodName: "file_delay_claim",
      argsPreview: "Waiting for PNR and disruption reason...",
      status: "pending",
    },
  ];

  const emit = () => onTraceUpdate(steps.map((s) => ({ ...s })));
  emit();

  async function runStep<T>(
    index: number,
    argsPreview: string,
    exec: () => Promise<T>
  ): Promise<T> {
    steps[index].argsPreview = argsPreview;
    steps[index].status = "running";
    emit();
    const start = performance.now();
    try {
      const result = await exec();
      steps[index].status = "done";
      steps[index].durationMs = Math.round(performance.now() - start);
      steps[index].result = result;
      emit();
      return result;
    } catch (err) {
      steps[index].status = "error";
      steps[index].durationMs = Math.round(performance.now() - start);
      steps[index].error = err instanceof Error ? err.message : String(err);
      emit();
      throw err;
    }
  }

  const flightStatus = await runStep<FlightStatusPayload>(
    0,
    JSON.stringify({ flight_query: userQuery }),
    () =>
      invokeOperation(
        mode,
        "check_flight_status",
        { flight_query: userQuery },
        () => TripRescueService.checkFlightStatus(userQuery)
      )
  );

  const altArgs = {
    origin_code: flightStatus.origin_code,
    destination_code: flightStatus.destination_code,
    original_flight: flightStatus.flight_number,
    auto_book: true,
  };
  const alternateFlight = await runStep<AlternateFlightPayload>(
    1,
    JSON.stringify(altArgs),
    () =>
      invokeOperation(mode, "find_alternate_flights", altArgs, () =>
        TripRescueService.findAlternateFlights(
          altArgs.origin_code,
          altArgs.destination_code,
          altArgs.original_flight,
          altArgs.auto_book
        )
      )
  );

  const newCheckinTime = computeCheckinWindow(alternateFlight.arrival_time);
  const hotelArgs = {
    hotel_booking_id: flightStatus.hotel_booking_id,
    new_checkin_time: newCheckinTime,
    reason: `${flightStatus.flight_number} ${flightStatus.status}, rebooked ${alternateFlight.booked_flight_number}`,
  };
  const hotelCheckin = await runStep<HotelCheckinPayload>(
    2,
    JSON.stringify(hotelArgs),
    () =>
      invokeOperation(mode, "update_hotel_checkin", hotelArgs, () =>
        TripRescueService.updateHotelCheckin(
          hotelArgs.hotel_booking_id,
          hotelArgs.new_checkin_time,
          hotelArgs.reason
        )
      )
  );

  const claimType =
    flightStatus.status === "CANCELLED"
      ? "CANCELLATION_COMPENSATION"
      : "DELAY_COMPENSATION";
  const claimArgs = {
    pnr: flightStatus.pnr,
    disrupted_flight: flightStatus.flight_number,
    claim_type: claimType,
    reason: flightStatus.reason,
  };
  const delayClaim = await runStep<DelayClaimPayload>(
    3,
    JSON.stringify(claimArgs),
    () =>
      invokeOperation(mode, "file_delay_claim", claimArgs, () =>
        TripRescueService.fileDelayClaim(
          claimArgs.pnr,
          claimArgs.disrupted_flight,
          claimArgs.claim_type,
          claimArgs.reason
        )
      )
  );

  return {
    flightStatus,
    alternateFlight,
    hotelCheckin,
    delayClaim,
    transportMode: mode,
  };
}
