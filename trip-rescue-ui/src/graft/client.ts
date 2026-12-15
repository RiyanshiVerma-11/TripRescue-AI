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
  flightStatus?: FlightStatusPayload;
  alternateFlight?: AlternateFlightPayload;
  hotelCheckin?: HotelCheckinPayload;
  delayClaim?: DelayClaimPayload;
  transportMode: TransportMode;
}

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: {
    type: "object";
    properties?: Record<string, unknown>;
    required?: string[];
  };
}

const GRAFT_HOST_ENV = (import.meta.env.VITE_GRAFT_HOST ?? "").trim();
const RUNTIME_RENDER_HOST =
  typeof window !== "undefined" &&
  window.location.hostname.endsWith(".onrender.com")
    ? "trip-rescue-backend.onrender.com"
    : "";
const NORMALIZED_HOST = (GRAFT_HOST_ENV || RUNTIME_RENDER_HOST)
  .replace(/^https?:\/\//, "")
  .replace(/^wss?:\/\//, "")
  .replace(/\/+$/, "");

export const GRAFT_WS_URL =
  import.meta.env.VITE_GRAFT_WS_URL ??
  (NORMALIZED_HOST ? `wss://${NORMALIZED_HOST}/ws` : "ws://localhost/ws");

export const GRAFT_MCP_URL =
  import.meta.env.VITE_GRAFT_MCP_URL ??
  (NORMALIZED_HOST ? `https://${NORMALIZED_HOST}/mcp` : "http://localhost:80/mcp");

export const GRAFT_VISION_URL = GRAFT_MCP_URL.replace(/\/mcp$/, "/GV");

export const GRAFT_GATEWAY_LABEL = NORMALIZED_HOST ? "Gateway" : "Gateway :80";

GraftConfig.host = GRAFT_WS_URL;
GraftConfig.stateless = true;

let mcpSessionId: string | null = null;

/** Unwrap double-encoded JSON returned in MCP text content when needed. */
export function parseBackendJson<T>(raw: unknown): T {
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
    throw new Error(
      "MCP endpoint did not return Mcp-Session-Id (switch transport to Graft WS for cross-origin browser calls)"
    );
  }
  mcpSessionId = sid;
  return sid;
}

/** Perform an authenticated MCP JSON-RPC request, re-initializing if the session expired. */
async function postMcpRpc(method: string, params: Record<string, unknown>) {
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
        method,
        params,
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
    throw new Error(`MCP ${method} failed with HTTP ${res.status}`);
  }

  const payload = await res.json();
  if (payload.error) {
    throw new Error(payload.error.message || `MCP error in ${method}`);
  }
  return payload.result;
}

/** Discover live MCP tool schemas exposed by Graftcode Gateway via `tools/list`. */
export async function discoverMcpTools(): Promise<McpToolDefinition[]> {
  const result = await postMcpRpc("tools/list", {});
  const tools = Array.isArray(result?.tools) ? result.tools : [];
  return tools.map((tool: Record<string, unknown>) => ({
    name: String(tool.name ?? ""),
    description: String(tool.description ?? ""),
    inputSchema: (tool.inputSchema as McpToolDefinition["inputSchema"]) ?? {
      type: "object",
      properties: {},
    },
  }));
}

/** Execute one MCP tool over HTTP POST /mcp. */
export async function callMcpTool<T>(
  toolName: string,
  args: Record<string, unknown>
): Promise<T> {
  const result = await postMcpRpc("tools/call", {
    name: toolName,
    arguments: args,
  });
  const rawValue =
    result?.structuredContent?.value ?? result?.content?.[0]?.text;
  return parseBackendJson<T>(rawValue);
}

/** Add 45 minutes to an ISO-8601 +05:30 timestamp for hotel arrival transfer. */
export function computeCheckinWindow(arrivalIso: string): string {
  const parsed = new Date(arrivalIso);
  if (Number.isNaN(parsed.getTime())) {
    return "2026-12-16T00:15:00+05:30";
  }
  const shiftedMs = parsed.getTime() + 45 * 60 * 1000;
  const istOffsetMs = 5.5 * 60 * 60 * 1000;
  const ist = new Date(shiftedMs + istOffsetMs);
  return ist.toISOString().replace("Z", "+05:30").slice(0, 19) + "+05:30";
}

/** Invoke any TripRescue backend tool via Graftcode WebSocket or MCP HTTP. */
export async function invokeBackendTool(
  mode: TransportMode,
  toolName: string,
  args: Record<string, unknown>
): Promise<unknown> {
  if (mode === "mcp-http") {
    return callMcpTool(toolName, args);
  }

  switch (toolName) {
    case "check_flight_status": {
      const raw = await TripRescueService.checkFlightStatus(
        String(args.flight_query ?? "")
      );
      return parseBackendJson(raw);
    }
    case "find_alternate_flights": {
      const raw = await TripRescueService.findAlternateFlights(
        String(args.origin_code ?? ""),
        String(args.destination_code ?? ""),
        String(args.original_flight ?? ""),
        Boolean(args.auto_book)
      );
      return parseBackendJson(raw);
    }
    case "update_hotel_checkin": {
      const raw = await TripRescueService.updateHotelCheckin(
        String(args.hotel_booking_id ?? ""),
        String(args.new_checkin_time ?? ""),
        String(args.reason ?? "")
      );
      return parseBackendJson(raw);
    }
    case "file_delay_claim": {
      const raw = await TripRescueService.fileDelayClaim(
        String(args.pnr ?? ""),
        String(args.disrupted_flight ?? ""),
        String(args.claim_type ?? ""),
        String(args.reason ?? "")
      );
      return parseBackendJson(raw);
    }
    default:
      throw new Error(`Unknown TripRescue tool: ${toolName}`);
  }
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
