import Anthropic from "@anthropic-ai/sdk";
import { Content, FunctionDeclaration, GoogleGenAI, Part } from "@google/genai";
import {
  AlternateFlightPayload,
  CabReschedulePayload,
  computeCheckinWindow,
  DelayClaimPayload,
  discoverMcpTools,
  DownstreamConflictsPayload,
  FlightStatusPayload,
  HotelCheckinPayload,
  invokeBackendTool,
  McpToolDefinition,
  RecoveryBundle,
  ServerOrchestrationPayload,
  TraceStep,
  TransportMode,
} from "./client";

export type LlmProvider = "gemini" | "groq" | "anthropic";
export type LlmProviderPref = "auto" | LlmProvider;
export type OrchestratorKind =
  | "gemini-2-5-flash"
  | "groq-llama-3-3-70b"
  | "claude-opus-5-5"
  | "dynamic-mcp-planner";

export function detectLlmProvider(
  apiKey: string | null | undefined,
  pref: LlmProviderPref = "auto"
): LlmProvider | null {
  const cleaned = apiKey?.trim() ?? "";
  if (!cleaned) return null;
  if (pref === "gemini" || pref === "groq" || pref === "anthropic") return pref;
  if (cleaned.startsWith("sk-ant-")) return "anthropic";
  if (cleaned.startsWith("gsk_")) return "groq";
  if (cleaned.startsWith("AIza")) return "gemini";
  return "gemini";
}

export interface AgentRunResult {
  assistantText: string;
  bundle?: RecoveryBundle;
  orchestrator: OrchestratorKind;
  orchestratorModel?: string;
  discoveredTools: string[];
  steps: TraceStep[];
}

const CANONICAL_MCP_TOOLS: McpToolDefinition[] = [
  {
    name: "check_flight_status",
    description:
      "Call this first whenever a traveller asks about a flight, route, PNR, delay, or cancellation. Parses Hinglish or English input and returns live flight status, disruption reason, and linked hotel details.",
    inputSchema: {
      type: "object",
      properties: {
        flight_query: {
          type: "string",
          description: "Natural language query, route, PNR (e.g. DEL882), or flight number (e.g. AI-505).",
        },
      },
      required: ["flight_query"],
    },
  },
  {
    name: "find_alternate_flights",
    description:
      "Call this when the traveller needs alternate flight options or rebooking on a disrupted route. Set auto_book=false if they only ask to compare or choose options; set auto_book=true to confirm the earliest zero-fare seat.",
    inputSchema: {
      type: "object",
      properties: {
        origin_code: { type: "string", description: "3-letter origin IATA code (e.g. DEL)." },
        destination_code: { type: "string", description: "3-letter destination IATA code (e.g. BLR)." },
        original_flight: { type: "string", description: "Disrupted flight number (e.g. AI-505)." },
        auto_book: { type: "boolean", description: "True to confirm the earliest zero-fare alternate flight." },
      },
      required: ["origin_code", "destination_code", "original_flight", "auto_book"],
    },
  },
  {
    name: "confirm_alternate_flight",
    description:
      "Call this when the traveller specifies an exact alternate flight number (e.g. 6E-6412 or QP-1359) and optional seat preference to confirm rebooking.",
    inputSchema: {
      type: "object",
      properties: {
        origin_code: { type: "string", description: "3-letter origin IATA code (e.g. DEL)." },
        destination_code: { type: "string", description: "3-letter destination IATA code (e.g. BLR)." },
        original_flight: { type: "string", description: "Original disrupted flight number (e.g. AI-505)." },
        selected_flight: { type: "string", description: "Chosen alternate flight number (e.g. 6E-6412)." },
        seat_number: { type: "string", description: "Selected seat code (e.g. 12A (Window) or 12C (Aisle))." },
      },
      required: [
        "origin_code",
        "destination_code",
        "original_flight",
        "selected_flight",
        "seat_number",
      ],
    },
  },
  {
    name: "update_hotel_checkin",
    description:
      "Call this when the traveller needs their linked hotel reservation shifted to late check-in (use arrival_time + 45 minutes in +05:30 ISO-8601 format) with a late-fee waiver.",
    inputSchema: {
      type: "object",
      properties: {
        hotel_booking_id: { type: "string", description: "Hotel booking ID returned by check_flight_status." },
        new_checkin_time: { type: "string", description: "ISO-8601 +05:30 check-in timestamp." },
        reason: { type: "string", description: "Flight disruption reason for the late-fee waiver." },
      },
      required: ["hotel_booking_id", "new_checkin_time", "reason"],
    },
  },
  {
    name: "file_delay_claim",
    description:
      "Call this when the traveller asks to file a DGCA compensation or refund claim for a delayed or cancelled flight.",
    inputSchema: {
      type: "object",
      properties: {
        pnr: { type: "string", description: "Original PNR from check_flight_status." },
        disrupted_flight: { type: "string", description: "Disrupted flight number." },
        claim_type: {
          type: "string",
          description: "CANCELLATION_COMPENSATION or DELAY_COMPENSATION.",
        },
        reason: { type: "string", description: "Disruption reason from check_flight_status." },
      },
      required: ["pnr", "disrupted_flight", "claim_type", "reason"],
    },
  },
  {
    name: "reschedule_airport_cab",
    description:
      "Call this after flight arrival time is known to shift airport pickup cab to landing + 20m exit buffer and align hotel drop-off.",
    inputSchema: {
      type: "object",
      properties: {
        pnr: { type: "string", description: "Original PNR from check_flight_status." },
        arrival_time: { type: "string", description: "ISO-8601 +05:30 flight landing timestamp." },
        hotel_name: { type: "string", description: "Linked hotel name from check_flight_status." },
        destination_city: { type: "string", description: "Destination city name." },
      },
      required: ["pnr", "arrival_time", "hotel_name", "destination_city"],
    },
  },
  {
    name: "check_downstream_conflicts",
    description:
      "Call this to check real downstream conflicts (hotel dinner cutoff, overnight rest before 09:00, and any meeting/call time mentioned in the user's message).",
    inputSchema: {
      type: "object",
      properties: {
        pnr: { type: "string", description: "Original PNR from check_flight_status." },
        original_arrival_time: { type: "string", description: "Original scheduled arrival ISO-8601 timestamp." },
        new_arrival_time: { type: "string", description: "New confirmed landing ISO-8601 timestamp." },
        user_query: { type: "string", description: "Original traveler message to check any mentioned meeting/dinner times." },
      },
      required: ["pnr", "original_arrival_time", "new_arrival_time", "user_query"],
    },
  },
];

const SYSTEM_PROMPT = [
  "You are TripRescue AI, a helpful Indian flight disruption concierge.",
  "Select and invoke ONLY the TripRescue tools needed to answer the user's request:",
  "- If the user only asks for flight status or delay reason, call only check_flight_status.",
  "- If the user asks to compare or choose alternate flights without auto-booking, call check_flight_status and then find_alternate_flights with auto_book=false, then stop so they can pick a flight and seat in the receipt.",
  "- If find_alternate_flights returns requires_approval=true and booked_flight_number is empty (no zero-fare seats available), stop and ask the traveller to pick a paid option in the receipt before updating hotel, cab, conflicts, or filing the claim.",
  "- If the user names a specific alternate flight (e.g. 6E-6412), call confirm_alternate_flight -> update_hotel_checkin (arrival_time + 45m) -> reschedule_airport_cab -> check_downstream_conflicts -> file_delay_claim.",
  "- If the user asks only about hotel check-in, call check_flight_status and update_hotel_checkin.",
  "- If the user asks only about airport cab or schedule conflicts, call check_flight_status and reschedule_airport_cab / check_downstream_conflicts.",
  "- If the user asks only about a DGCA compensation claim, call check_flight_status and file_delay_claim.",
  "- If the user asks to rescue or manage the whole disrupted trip (e.g. flight cancelled/delayed, rebook + hotel + cab + claim, sab manage kar do), call check_flight_status -> find_alternate_flights (auto_book=true), and if a flight was booked proceed with update_hotel_checkin (+45m) -> reschedule_airport_cab -> check_downstream_conflicts -> file_delay_claim.",
  "Always ground your response strictly in the JSON values returned by the tools. Reply clearly in plain Hinglish or English without technical jargon.",
].join("\n");

function formatTimeShort(iso: string): string {
  const match = iso.match(/T(\d{2}:\d{2})/);
  return match ? match[1] : iso;
}

function buildDynamicSummary(bundle: RecoveryBundle): string {
  const parts: string[] = [];
  if (bundle.flightStatus) {
    const f = bundle.flightStatus;
    const delayNote =
      f.delay_minutes > 0 ? ` (${f.delay_minutes} min delay)` : "";
    parts.push(
      `${f.airline} ${f.flight_number} (${f.origin_code} → ${f.destination_code}, PNR ${f.pnr}) ka status ${f.status}${delayNote} hai — ${f.reason}.`
    );
  }
  if (bundle.alternateFlight) {
    const a = bundle.alternateFlight;
    if (a.booked_flight_number) {
      parts.push(
        `Nayi flight ${a.booked_airline} ${a.booked_flight_number} (PNR ${a.new_pnr}, Seat ${a.seat_number}) confirm ho gayi hai — departure ${formatTimeShort(a.departure_time)}, fare difference INR ${a.fare_difference_inr}.`
      );
    } else if (a.options.length > 0) {
      if (a.requires_approval) {
        parts.push(
          `Free replacement seats full hain. Neeche se ${a.options.length} available paid options mein se apni flight aur seat choose karein — hotel check-in aur DGCA claim usi ke baad update honge.`
        );
      } else {
        const top = a.options[0];
        parts.push(
          `${a.options.length} alternate flights mile hain (earliest: ${top.airline} ${top.flight_number} at ${formatTimeShort(top.departure_time)}, fare diff INR ${top.fare_difference_inr}). Neeche se apni flight aur seat select karke confirm karein.`
        );
      }
    }
  }
  if (bundle.hotelCheckin) {
    const h = bundle.hotelCheckin;
    parts.push(
      `${h.hotel_name} check-in ${formatTimeShort(h.updated_checkin)} par shift ho gaya (${h.confirmation_code}, late-fee waived).`
    );
  }
  if (bundle.cabReschedule) {
    const cab = bundle.cabReschedule;
    parts.push(
      `Airport cab (${cab.cab_booking_id}) ${formatTimeShort(cab.pickup_time)} par sync ho gayi.`
    );
  }
  if (bundle.downstreamConflicts && bundle.downstreamConflicts.conflict_count > 0) {
    parts.push(
      `${bundle.downstreamConflicts.conflict_count} downstream schedule alert bhi detect hua hai — neeche summary dekhein.`
    );
  }
  if (bundle.delayClaim) {
    const c = bundle.delayClaim;
    parts.push(
      `DGCA claim ${c.claim_id} file ho gaya — INR ${c.eligible_amount_inr.toLocaleString("en-IN")} (${c.payout_method}).`
    );
  }
  return parts.join(" ");
}

function recordToolOutput(
  bundle: RecoveryBundle,
  toolName: string,
  result: unknown
): void {
  if (!result || typeof result !== "object") return;
  if (toolName === "check_flight_status") {
    bundle.flightStatus = result as FlightStatusPayload;
  } else if (
    toolName === "find_alternate_flights" ||
    toolName === "confirm_alternate_flight"
  ) {
    bundle.alternateFlight = result as AlternateFlightPayload;
  } else if (toolName === "update_hotel_checkin") {
    bundle.hotelCheckin = result as HotelCheckinPayload;
  } else if (toolName === "reschedule_airport_cab") {
    bundle.cabReschedule = result as CabReschedulePayload;
  } else if (toolName === "check_downstream_conflicts") {
    bundle.downstreamConflicts = result as DownstreamConflictsPayload;
  } else if (toolName === "file_delay_claim") {
    bundle.delayClaim = result as DelayClaimPayload;
  }
}

async function resolveToolCatalog(mode: TransportMode): Promise<{
  tools: McpToolDefinition[];
  discoveredTools: string[];
}> {
  if (mode === "mcp-http") {
    try {
      const liveTools = await discoverMcpTools();
      if (liveTools.length > 0) {
        const enriched = liveTools.map((live) => {
          const fallback = CANONICAL_MCP_TOOLS.find((c) => c.name === live.name);
          return {
            name: live.name,
            description: fallback?.description || live.description,
            inputSchema:
              live.inputSchema?.properties &&
                Object.keys(live.inputSchema.properties).length > 0
                ? live.inputSchema
                : fallback?.inputSchema ?? { type: "object", properties: {} },
          };
        });
        return {
          tools: enriched,
          discoveredTools: liveTools.map((t) => t.name),
        };
      }
    } catch {
      // Fall back to canonical definitions if tools/list fails before tool call surfaces connection error.
    }
  }
  return {
    tools: CANONICAL_MCP_TOOLS,
    discoveredTools: CANONICAL_MCP_TOOLS.map((t) => t.name),
  };
}

interface PlannedIntents {
  checkStatus: boolean;
  findAlternates: boolean;
  autoBook: boolean;
  updateHotel: boolean;
  rescheduleCab: boolean;
  checkConflicts: boolean;
  fileClaim: boolean;
}

function classifyPromptIntent(query: string): PlannedIntents {
  const q = query.toLowerCase();
  const mentionsOptionsOnly =
    /\b(options|compare|list|without booking|sirf dekho|check alternates|available flights|choose flight|pick flight|select seat|dikhao|kaunsi flights|bina book)\b/i.test(
      q
    );
  const asksAll =
    /\b(sab|all|manage|rescue|everything|full|rebook\s*\+|cancel ho)\b/i.test(q);
  const mentionsStatus =
    /\b(status|kya hua|kahan|delayed\?|on time|reason|check flight|check status)\b/i.test(
      q
    );
  const mentionsAlternate =
    /\b(alternate|rebook|book another|other flight|new flight|next flight|shift flight)\b/i.test(
      q
    );
  const mentionsHotel = /\b(hotel|check-in|checkin|late arrival|stay)\b/i.test(q);
  const mentionsCab = /\b(cab|taxi|uber|ola|pickup|pick-up|driver)\b/i.test(q);
  const mentionsConflict =
    /\b(conflict|meeting|dinner|schedule|call|overlap|baje|am|pm)\b/i.test(q);
  const mentionsClaim =
    /\b(claim|refund|compensation|dgca|payout|voucher)\b/i.test(q);

  if (mentionsOptionsOnly) {
    return {
      checkStatus: true,
      findAlternates: true,
      autoBook: false,
      updateHotel: false,
      rescheduleCab: false,
      checkConflicts: false,
      fileClaim: false,
    };
  }

  if (asksAll) {
    return {
      checkStatus: true,
      findAlternates: true,
      autoBook: true,
      updateHotel: true,
      rescheduleCab: true,
      checkConflicts: true,
      fileClaim: true,
    };
  }

  const specificMatches = [
    mentionsAlternate,
    mentionsHotel,
    mentionsCab,
    mentionsConflict,
    mentionsClaim,
  ].filter(Boolean).length;

  if (mentionsStatus && specificMatches === 0) {
    return {
      checkStatus: true,
      findAlternates: false,
      autoBook: false,
      updateHotel: false,
      rescheduleCab: false,
      checkConflicts: false,
      fileClaim: false,
    };
  }

  if (specificMatches > 0) {
    return {
      checkStatus: true,
      findAlternates: mentionsAlternate,
      autoBook: mentionsAlternate,
      updateHotel: mentionsHotel,
      rescheduleCab: mentionsCab || mentionsAlternate,
      checkConflicts: mentionsConflict || mentionsAlternate,
      fileClaim: mentionsClaim,
    };
  }

  // Default for a bare PNR, route, or disruption description is full trip rescue.
  return {
    checkStatus: true,
    findAlternates: true,
    autoBook: true,
    updateHotel: true,
    rescheduleCab: true,
    checkConflicts: true,
    fileClaim: true,
  };
}

async function runClaudeMcpLoop(
  userQuery: string,
  mode: TransportMode,
  apiKey: string,
  toolsCatalog: McpToolDefinition[],
  discoveredTools: string[],
  onTraceUpdate: (steps: TraceStep[]) => void
): Promise<AgentRunResult> {
  const client = new Anthropic({
    apiKey,
    dangerouslyAllowBrowser: true,
  });

  const anthropicTools: Anthropic.Tool[] = toolsCatalog.map((tool) => ({
    name: tool.name,
    description: tool.description,
    input_schema: {
      type: "object",
      properties: tool.inputSchema.properties ?? {},
      ...(tool.inputSchema.required
        ? { required: tool.inputSchema.required }
        : {}),
    },
  }));

  const steps: TraceStep[] = [];
  const emit = () => onTraceUpdate(steps.map((s) => ({ ...s })));
  emit();

  const bundle: RecoveryBundle = { transportMode: mode };
  const messages: Anthropic.MessageParam[] = [
    { role: "user", content: userQuery },
  ];

  let finalText = "";
  const maxTurns = 8;

  for (let turn = 0; turn < maxTurns; turn++) {
    let response: Anthropic.Message;
    try {
      response = await client.messages.create({
        model: "claude-opus-5-5",
        max_tokens: 4096,
        thinking: { type: "adaptive" },
        tool_choice: { type: "auto" },
        system: SYSTEM_PROMPT,
        tools: anthropicTools,
        messages,
      });
    } catch (err) {
      if (err instanceof Anthropic.AuthenticationError) {
        throw new Error(
          "Anthropic API key rejected (AuthenticationError). Check or clear your Claude key in Settings."
        );
      }
      if (err instanceof Anthropic.RateLimitError) {
        throw new Error("Anthropic rate limit reached. Retry in a moment.");
      }
      if (err instanceof Anthropic.BadRequestError) {
        throw new Error(`Claude BadRequestError: ${err.message}`);
      }
      if (err instanceof Anthropic.APIError) {
        throw new Error(`Claude API error (${err.status ?? "unknown"}): ${err.message}`);
      }
      throw err;
    }

    const textParts = response.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text.trim())
      .filter(Boolean);
    if (textParts.length > 0) {
      finalText = textParts.join("\n\n");
    }

    if (response.stop_reason === "refusal") {
      return {
        assistantText:
          finalText || "Claude declined to process this request for safety reasons.",
        bundle: bundle.flightStatus ? bundle : undefined,
        orchestrator: "claude-opus-5-5",
        discoveredTools,
        steps,
      };
    }

    const toolUseBlocks = response.content.filter(
      (b): b is Anthropic.ToolUseBlock => b.type === "tool_use"
    );

    if (toolUseBlocks.length === 0 || response.stop_reason === "end_turn") {
      break;
    }

    if (response.stop_reason === "max_tokens") {
      throw new Error("Claude response reached max_tokens before finishing tool arguments.");
    }

    messages.push({ role: "assistant", content: response.content });

    const toolResults: Anthropic.ToolResultBlockParam[] = [];
    for (const toolBlock of toolUseBlocks) {
      const args =
        toolBlock.input && typeof toolBlock.input === "object"
          ? (toolBlock.input as Record<string, unknown>)
          : {};
      const stepIndex = steps.length;
      steps.push({
        id: `step-${stepIndex + 1}`,
        methodName: toolBlock.name,
        argsPreview: JSON.stringify(args),
        status: "running",
      });
      emit();

      const start = performance.now();
      try {
        const result = await invokeBackendTool(mode, toolBlock.name, args);
        steps[stepIndex].status = "done";
        steps[stepIndex].durationMs = Math.round(performance.now() - start);
        steps[stepIndex].result = result;
        emit();

        recordToolOutput(bundle, toolBlock.name, result);
        toolResults.push({
          type: "tool_result",
          tool_use_id: toolBlock.id,
          content: JSON.stringify(result),
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        steps[stepIndex].status = "error";
        steps[stepIndex].durationMs = Math.round(performance.now() - start);
        steps[stepIndex].error = message;
        emit();

        toolResults.push({
          type: "tool_result",
          tool_use_id: toolBlock.id,
          is_error: true,
          content: message,
        });
        throw err;
      }
    }

    messages.push({ role: "user", content: toolResults });
  }

  return {
    assistantText: finalText || buildDynamicSummary(bundle),
    bundle: bundle.flightStatus?.found ? bundle : undefined,
    orchestrator: "claude-opus-5-5",
    discoveredTools,
    steps,
  };
}

async function executePlannedTraceStep<T>(
  steps: TraceStep[],
  emit: () => void,
  mode: TransportMode,
  methodName: string,
  args: Record<string, unknown>
): Promise<T> {
  const idx = steps.findIndex((s) => s.methodName === methodName);
  steps[idx].argsPreview = JSON.stringify(args);
  steps[idx].status = "running";
  emit();

  const start = performance.now();
  try {
    const result = (await invokeBackendTool(mode, methodName, args)) as T;
    steps[idx].status = "done";
    steps[idx].durationMs = Math.round(performance.now() - start);
    steps[idx].result = result;
    emit();
    return result;
  } catch (err) {
    steps[idx].status = "error";
    steps[idx].durationMs = Math.round(performance.now() - start);
    steps[idx].error = err instanceof Error ? err.message : String(err);
    emit();
    throw err;
  }
}

async function runDynamicIntentPlanner(
  userQuery: string,
  mode: TransportMode,
  discoveredTools: string[],
  onTraceUpdate: (steps: TraceStep[]) => void
): Promise<AgentRunResult> {
  const plan = classifyPromptIntent(userQuery);
  const plannedNames = [
    plan.checkStatus ? "check_flight_status" : null,
    plan.findAlternates ? "find_alternate_flights" : null,
    plan.updateHotel ? "update_hotel_checkin" : null,
    plan.rescheduleCab ? "reschedule_airport_cab" : null,
    plan.checkConflicts ? "check_downstream_conflicts" : null,
    plan.fileClaim ? "file_delay_claim" : null,
  ].filter((name): name is string => Boolean(name));

  const steps: TraceStep[] = plannedNames.map((name, idx) => ({
    id: `step-${idx + 1}`,
    methodName: name,
    argsPreview:
      idx === 0
        ? JSON.stringify({ flight_query: userQuery })
        : "Waiting for previous step...",
    status: "pending",
  }));

  const emit = () => onTraceUpdate(steps.map((s) => ({ ...s })));
  emit();

  const bundle: RecoveryBundle = { transportMode: mode };

  const flightStatus = await executePlannedTraceStep<FlightStatusPayload>(
    steps,
    emit,
    mode,
    "check_flight_status",
    { flight_query: userQuery }
  );

  if (!flightStatus.found) {
    const singleStep = steps.slice(0, 1);
    onTraceUpdate(singleStep.map((s) => ({ ...s })));
    return {
      assistantText: flightStatus.summary,
      bundle: undefined,
      orchestrator: "dynamic-mcp-planner",
      discoveredTools,
      steps: singleStep,
    };
  }

  bundle.flightStatus = flightStatus;

  if (plan.findAlternates) {
    bundle.alternateFlight = await executePlannedTraceStep<AlternateFlightPayload>(
      steps,
      emit,
      mode,
      "find_alternate_flights",
      {
        origin_code: flightStatus.origin_code,
        destination_code: flightStatus.destination_code,
        original_flight: flightStatus.flight_number,
        auto_book: plan.autoBook,
      }
    );

    // Pause before shifting hotel or filing claim if traveler still needs to pick/confirm a flight.
    if (!bundle.alternateFlight.booked_flight_number) {
      return {
        assistantText: buildDynamicSummary(bundle),
        bundle,
        orchestrator: "dynamic-mcp-planner",
        discoveredTools,
        steps,
      };
    }
  }

  const baseArrival =
    bundle.alternateFlight?.arrival_time ?? flightStatus.scheduled_arrival;

  if (plan.updateHotel) {
    bundle.hotelCheckin = await executePlannedTraceStep<HotelCheckinPayload>(
      steps,
      emit,
      mode,
      "update_hotel_checkin",
      {
        hotel_booking_id: flightStatus.hotel_booking_id,
        new_checkin_time: computeCheckinWindow(baseArrival),
        reason: `${flightStatus.flight_number} ${flightStatus.status}`,
      }
    );
  }

  if (plan.rescheduleCab) {
    bundle.cabReschedule = await executePlannedTraceStep<CabReschedulePayload>(
      steps,
      emit,
      mode,
      "reschedule_airport_cab",
      {
        pnr: flightStatus.pnr,
        arrival_time: baseArrival,
        hotel_name: flightStatus.hotel_name,
        destination_city: flightStatus.destination_city,
      }
    );
  }

  if (plan.checkConflicts) {
    bundle.downstreamConflicts =
      await executePlannedTraceStep<DownstreamConflictsPayload>(
        steps,
        emit,
        mode,
        "check_downstream_conflicts",
        {
          pnr: flightStatus.pnr,
          original_arrival_time: flightStatus.scheduled_arrival,
          new_arrival_time: baseArrival,
          user_query: userQuery,
        }
      );
  }

  if (plan.fileClaim) {
    const claimType =
      flightStatus.status === "CANCELLED"
        ? "CANCELLATION_COMPENSATION"
        : "DELAY_COMPENSATION";
    bundle.delayClaim = await executePlannedTraceStep<DelayClaimPayload>(
      steps,
      emit,
      mode,
      "file_delay_claim",
      {
        pnr: flightStatus.pnr,
        disrupted_flight: flightStatus.flight_number,
        claim_type: claimType,
        reason: flightStatus.reason,
      }
    );
  }

  return {
    assistantText: buildDynamicSummary(bundle),
    bundle,
    orchestrator: "dynamic-mcp-planner",
    discoveredTools,
    steps,
  };
}

export interface ConfirmSelectedFlightParams {
  flightStatus: FlightStatusPayload;
  selectedFlightNumber: string;
  seatNumber: string;
  originalQuery?: string;
  existingClaim?: DelayClaimPayload;
  mode: TransportMode;
  onTraceUpdate: (steps: TraceStep[]) => void;
}

export interface ConfirmSelectedFlightResult {
  alternateFlight: AlternateFlightPayload;
  hotelCheckin: HotelCheckinPayload;
  cabReschedule: CabReschedulePayload;
  downstreamConflicts: DownstreamConflictsPayload;
  delayClaim: DelayClaimPayload;
  assistantText: string;
  steps: TraceStep[];
}

/**
 * Confirm a user-selected alternate flight and seat, dynamically shift hotel
 * check-in (+45m), reschedule airport cab (+20m), evaluate downstream conflicts,
 * and ensure DGCA claim filing.
 */
export async function confirmUserSelectedFlight({
  flightStatus,
  selectedFlightNumber,
  seatNumber,
  originalQuery = "",
  existingClaim,
  mode,
  onTraceUpdate,
}: ConfirmSelectedFlightParams): Promise<ConfirmSelectedFlightResult> {
  const stepNames = [
    "confirm_alternate_flight",
    "update_hotel_checkin",
    "reschedule_airport_cab",
    "check_downstream_conflicts",
    ...(existingClaim ? [] : ["file_delay_claim"]),
  ];

  const steps: TraceStep[] = stepNames.map((name, idx) => ({
    id: `confirm-step-${idx + 1}`,
    methodName: name,
    argsPreview: "Waiting to execute...",
    status: "pending",
  }));

  const emit = () => onTraceUpdate(steps.map((s) => ({ ...s })));
  emit();

  const alternateFlight = await executePlannedTraceStep<AlternateFlightPayload>(
    steps,
    emit,
    mode,
    "confirm_alternate_flight",
    {
      origin_code: flightStatus.origin_code,
      destination_code: flightStatus.destination_code,
      original_flight: flightStatus.flight_number,
      selected_flight: selectedFlightNumber,
      seat_number: seatNumber,
    }
  );

  const hotelCheckin = await executePlannedTraceStep<HotelCheckinPayload>(
    steps,
    emit,
    mode,
    "update_hotel_checkin",
    {
      hotel_booking_id: flightStatus.hotel_booking_id,
      new_checkin_time: computeCheckinWindow(alternateFlight.arrival_time),
      reason: `Rebooked on ${alternateFlight.booked_flight_number} (${flightStatus.flight_number} ${flightStatus.status})`,
    }
  );

  const cabReschedule = await executePlannedTraceStep<CabReschedulePayload>(
    steps,
    emit,
    mode,
    "reschedule_airport_cab",
    {
      pnr: flightStatus.pnr,
      arrival_time: alternateFlight.arrival_time,
      hotel_name: flightStatus.hotel_name,
      destination_city: flightStatus.destination_city,
    }
  );

  const downstreamConflicts =
    await executePlannedTraceStep<DownstreamConflictsPayload>(
      steps,
      emit,
      mode,
      "check_downstream_conflicts",
      {
        pnr: flightStatus.pnr,
        original_arrival_time: flightStatus.scheduled_arrival,
        new_arrival_time: alternateFlight.arrival_time,
        user_query: originalQuery,
      }
    );

  let delayClaim = existingClaim;
  if (!delayClaim) {
    const claimType =
      flightStatus.status === "CANCELLED"
        ? "CANCELLATION_COMPENSATION"
        : "DELAY_COMPENSATION";
    delayClaim = await executePlannedTraceStep<DelayClaimPayload>(
      steps,
      emit,
      mode,
      "file_delay_claim",
      {
        pnr: flightStatus.pnr,
        disrupted_flight: flightStatus.flight_number,
        claim_type: claimType,
        reason: flightStatus.reason,
      }
    );
  }

  const bundle: RecoveryBundle = {
    flightStatus,
    alternateFlight,
    hotelCheckin,
    cabReschedule,
    downstreamConflicts,
    delayClaim,
    transportMode: mode,
  };

  return {
    alternateFlight,
    hotelCheckin,
    cabReschedule,
    downstreamConflicts,
    delayClaim,
    assistantText: buildDynamicSummary(bundle),
    steps,
  };
}

const GEMINI_BROWSER_MODELS = [
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite",
] as const;

async function runGeminiSingleModelLoop(
  userQuery: string,
  mode: TransportMode,
  apiKey: string,
  modelId: string,
  toolsCatalog: McpToolDefinition[],
  discoveredTools: string[],
  onTraceUpdate: (steps: TraceStep[]) => void
): Promise<AgentRunResult> {
  const ai = new GoogleGenAI({ apiKey });

  const functionDeclarations: FunctionDeclaration[] = toolsCatalog.map(
    (tool) => ({
      name: tool.name,
      description: tool.description,
      parametersJsonSchema: {
        type: "object",
        properties: tool.inputSchema.properties ?? {},
        ...(tool.inputSchema.required
          ? { required: tool.inputSchema.required }
          : {}),
      },
    })
  );

  const steps: TraceStep[] = [];
  const emit = () => onTraceUpdate(steps.map((s) => ({ ...s })));
  emit();

  const bundle: RecoveryBundle = { transportMode: mode };
  const contents: Content[] = [
    { role: "user", parts: [{ text: userQuery }] },
  ];

  let finalText = "";
  const maxTurns = 8;

  for (let turn = 0; turn < maxTurns; turn++) {
    let response;
    try {
      response = await ai.models.generateContent({
        model: modelId,
        contents,
        config: {
          systemInstruction: SYSTEM_PROMPT,
          tools: [{ functionDeclarations }],
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (
        msg.includes("API_KEY_INVALID") ||
        msg.includes("API key not valid") ||
        msg.includes("401") ||
        msg.includes("403")
      ) {
        throw new Error(
          "Gemini API key rejected. Check or clear your Gemini key in Settings."
        );
      }
      if (msg.includes("429") || msg.includes("RESOURCE_EXHAUSTED")) {
        throw new Error(`Gemini rate limit reached (HTTP 429) on ${modelId}.`);
      }
      if (msg.includes("503") || msg.includes("UNAVAILABLE")) {
        throw new Error(`Gemini high demand (HTTP 503) on ${modelId}.`);
      }
      throw new Error(`Gemini API error: ${msg}`);
    }

    const turnText = response.text?.trim();
    if (turnText) {
      finalText = turnText;
    }

    const functionCalls = response.functionCalls;
    if (!functionCalls || functionCalls.length === 0) {
      break;
    }

    const modelContent = response.candidates?.[0]?.content;
    if (modelContent) {
      contents.push(modelContent);
    } else {
      contents.push({
        role: "model",
        parts: functionCalls.map((fc) => ({ functionCall: fc })),
      });
    }

    const responseParts: Part[] = [];
    for (const fc of functionCalls) {
      const toolName = fc.name ?? "";
      const args =
        fc.args && typeof fc.args === "object"
          ? (fc.args as Record<string, unknown>)
          : {};
      const stepIndex = steps.length;
      steps.push({
        id: `step-${stepIndex + 1}`,
        methodName: toolName,
        argsPreview: JSON.stringify(args),
        status: "running",
      });
      emit();

      const start = performance.now();
      try {
        const result = await invokeBackendTool(mode, toolName, args);
        steps[stepIndex].status = "done";
        steps[stepIndex].durationMs = Math.round(performance.now() - start);
        steps[stepIndex].result = result;
        emit();

        recordToolOutput(bundle, toolName, result);
        const structuredResult =
          result && typeof result === "object" && !Array.isArray(result)
            ? (result as Record<string, unknown>)
            : { result };
        responseParts.push({
          functionResponse: {
            name: toolName,
            response: structuredResult,
          },
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        steps[stepIndex].status = "error";
        steps[stepIndex].durationMs = Math.round(performance.now() - start);
        steps[stepIndex].error = message;
        emit();
        throw err;
      }
    }

    contents.push({ role: "user", parts: responseParts });
  }

  return {
    assistantText: finalText || buildDynamicSummary(bundle),
    bundle: bundle.flightStatus?.found ? bundle : undefined,
    orchestrator: "gemini-2-5-flash",
    orchestratorModel: modelId,
    discoveredTools,
    steps,
  };
}

async function runGeminiMcpLoop(
  userQuery: string,
  mode: TransportMode,
  apiKey: string,
  toolsCatalog: McpToolDefinition[],
  discoveredTools: string[],
  onTraceUpdate: (steps: TraceStep[]) => void
): Promise<AgentRunResult> {
  let lastErr: unknown;
  for (const modelId of GEMINI_BROWSER_MODELS) {
    try {
      return await runGeminiSingleModelLoop(
        userQuery,
        mode,
        apiKey,
        modelId,
        toolsCatalog,
        discoveredTools,
        onTraceUpdate
      );
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes("HTTP 503") || msg.includes("HTTP 429") || msg.includes("HTTP 404")) {
        continue;
      }
      throw err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("Gemini orchestration failed.");
}

const GROQ_BROWSER_MODELS = [
  "openai/gpt-oss-120b",
  "openai/gpt-oss-20b",
  "llama-3.3-70b-versatile",
] as const;

const GROQ_BROWSER_SYSTEM_PROMPT = [
  "You are TripRescue AI (Indian flight disruption concierge).",
  "IMPORTANT: check_flight_status resolves city routes like 'Delhi se Bangalore' directly to active PNRs in the booking DB - NEVER ask for a flight number or PNR first. Always call check_flight_status(flight_query=<full user message>) on turn 1.",
  "After check_flight_status:",
  "- Status only -> stop and reply.",
  "- Compare/choose options -> call find_alternate_flights(auto_book=false) and stop.",
  "- Specific alternate flight -> confirm_alternate_flight, then invoke ALL FOUR downstream tools: update_hotel_checkin(arrival_time+45m +05:30), reschedule_airport_cab, check_downstream_conflicts, and file_delay_claim.",
  "- Full rescue (e.g. sab manage kar do) -> find_alternate_flights(auto_book=true); if booked_flight_number set, invoke ALL FOUR downstream tools: update_hotel_checkin(arrival_time+45m +05:30), reschedule_airport_cab, check_downstream_conflicts, and file_delay_claim; if requires_approval=true and empty booked_flight_number, stop and ask traveler to pick in receipt.",
  "Reply in plain Hinglish or English using exact tool facts.",
].join("\n");

function compactToolResultForGroq(toolName: string, result: unknown): unknown {
  if (!result || typeof result !== "object" || Array.isArray(result)) return result;
  const r = result as Record<string, unknown>;
  if ("error" in r) return r;
  const pick = (keys: string[]) => {
    const out: Record<string, unknown> = {};
    for (const k of keys) {
      if (k in r) out[k] = r[k];
    }
    return out;
  };
  if (toolName === "check_flight_status") {
    return pick([
      "found", "pnr", "flight_number", "airline", "origin_code", "destination_code",
      "destination_city", "scheduled_arrival", "status", "delay_minutes", "reason",
      "passenger_name", "hotel_name", "hotel_booking_id", "summary",
    ]);
  }
  if (toolName === "find_alternate_flights" || toolName === "confirm_alternate_flight") {
    const out = pick([
      "success", "booked_flight_number", "booked_airline", "departure_time",
      "arrival_time", "seat_number", "new_pnr", "fare_difference_inr",
      "requires_approval", "summary",
    ]);
    if (!r.booked_flight_number && Array.isArray(r.options)) {
      out.options = r.options.slice(0, 3).map((o) => {
        const opt = o as Record<string, unknown>;
        return {
          flight_number: opt.flight_number,
          departure_time: opt.departure_time,
          arrival_time: opt.arrival_time,
          fare_difference_inr: opt.fare_difference_inr,
        };
      });
    }
    return out;
  }
  if (toolName === "update_hotel_checkin") {
    return pick(["success", "hotel_booking_id", "hotel_name", "updated_checkin", "late_checkin_fee_waived", "confirmation_code", "summary"]);
  }
  if (toolName === "reschedule_airport_cab") {
    return pick(["success", "cab_booking_id", "pickup_time", "estimated_hotel_arrival", "summary"]);
  }
  if (toolName === "check_downstream_conflicts") {
    const out = pick(["success", "arrival_shift_minutes", "conflict_count", "summary"]);
    if (Array.isArray(r.conflicts)) {
      out.conflicts = r.conflicts.map((c) => {
        const item = c as Record<string, unknown>;
        return { title: item.title, severity: item.severity };
      });
    }
    return out;
  }
  if (toolName === "file_delay_claim") {
    return pick(["success", "claim_id", "eligible_amount_inr", "meal_voucher_inr", "status", "summary"]);
  }
  return r;
}

async function runGroqSingleModelLoop(
  userQuery: string,
  mode: TransportMode,
  apiKey: string,
  modelId: string,
  toolsCatalog: McpToolDefinition[],
  discoveredTools: string[],
  onTraceUpdate: (steps: TraceStep[]) => void
): Promise<AgentRunResult> {
  const groqTools = toolsCatalog.map((tool) => ({
    type: "function" as const,
    function: {
      name: tool.name,
      description: tool.description,
      parameters: {
        type: "object",
        properties: tool.inputSchema.properties ?? {},
        ...(tool.inputSchema.required
          ? { required: tool.inputSchema.required }
          : {}),
      },
    },
  }));

  const steps: TraceStep[] = [];
  const emit = () => onTraceUpdate(steps.map((s) => ({ ...s })));
  emit();

  const bundle: RecoveryBundle = { transportMode: mode };
  const messages: Array<Record<string, unknown>> = [
    { role: "system", content: GROQ_BROWSER_SYSTEM_PROMPT },
    { role: "user", content: userQuery },
  ];

  let finalText = "";
  const maxTurns = 8;

  for (let turn = 0; turn < maxTurns; turn++) {
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: modelId,
        ...(modelId.startsWith("openai/gpt-oss")
          ? { reasoning_effort: "low" }
          : {}),
        messages,
        tools: groqTools,
        tool_choice: "auto",
      }),
    });

    if (!res.ok) {
      if (res.status === 401 || res.status === 403) {
        throw new Error("Groq API key rejected. Check or clear your Groq key in Settings.");
      }
      if (res.status === 429) {
        throw new Error(`Groq rate limit reached (HTTP 429) on ${modelId}.`);
      }
      throw new Error(`Groq API error (HTTP ${res.status}) on ${modelId}.`);
    }

    const data = (await res.json()) as {
      choices?: Array<{
        message?: {
          content?: string | null;
          tool_calls?: Array<{
            id: string;
            function?: { name?: string; arguments?: string };
          }>;
        };
      }>;
    };

    const msg = data.choices?.[0]?.message;
    if (!msg) break;
    if (msg.content?.trim()) {
      finalText = msg.content.trim();
    }

    const toolCalls = msg.tool_calls ?? [];
    if (toolCalls.length === 0) break;

    messages.push({
      role: "assistant",
      content: msg.content ?? null,
      tool_calls: toolCalls,
    });
    for (const tc of toolCalls) {
      const toolName = tc.function?.name ?? "";
      let args: Record<string, unknown> = {};
      try {
        args = tc.function?.arguments
          ? (JSON.parse(tc.function.arguments) as Record<string, unknown>)
          : {};
      } catch {
        args = {};
      }

      const stepIndex = steps.length;
      steps.push({
        id: `step-${stepIndex + 1}`,
        methodName: toolName,
        argsPreview: JSON.stringify(args),
        status: "running",
      });
      emit();

      const start = performance.now();
      try {
        const result = await invokeBackendTool(mode, toolName, args);
        steps[stepIndex].status = "done";
        steps[stepIndex].durationMs = Math.round(performance.now() - start);
        steps[stepIndex].result = result;
        emit();

        recordToolOutput(bundle, toolName, result);
        messages.push({
          role: "tool",
          tool_call_id: tc.id,
          name: toolName,
          content: JSON.stringify(compactToolResultForGroq(toolName, result)),
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        steps[stepIndex].status = "error";
        steps[stepIndex].durationMs = Math.round(performance.now() - start);
        steps[stepIndex].error = message;
        emit();
        throw err;
      }
    }
  }

  return {
    assistantText: finalText || buildDynamicSummary(bundle),
    bundle: bundle.flightStatus?.found ? bundle : undefined,
    orchestrator: "groq-llama-3-3-70b",
    orchestratorModel: modelId,
    discoveredTools,
    steps,
  };
}

async function runGroqMcpLoop(
  userQuery: string,
  mode: TransportMode,
  apiKey: string,
  toolsCatalog: McpToolDefinition[],
  discoveredTools: string[],
  onTraceUpdate: (steps: TraceStep[]) => void
): Promise<AgentRunResult> {
  let lastErr: unknown;
  for (const modelId of GROQ_BROWSER_MODELS) {
    try {
      return await runGroqSingleModelLoop(
        userQuery,
        mode,
        apiKey,
        modelId,
        toolsCatalog,
        discoveredTools,
        onTraceUpdate
      );
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes("HTTP 404") || msg.includes("HTTP 429")) {
        continue;
      }
      throw err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("Groq orchestration failed.");
}

/**
 * Execute a user query dynamically:
 * 1. If a browser-tab key (Gemini/Groq/Claude) or VITE_* override is present, runs directly.
 * 2. Otherwise delegates to server-side `.env` orchestration (Gemini 2.5 Flash -> Groq Llama 3.3 70B).
 * 3. Falls back automatically to the built-in zero-key intent planner if no keys succeed.
 */
export async function runDynamicTripRescue(
  userQuery: string,
  mode: TransportMode,
  llmApiKey: string | null,
  onTraceUpdate: (steps: TraceStep[]) => void,
  preferredProvider: LlmProviderPref = "auto"
): Promise<AgentRunResult> {
  const { tools, discoveredTools } = await resolveToolCatalog(mode);
  const envFallbackKey =
    llmApiKey === null
      ? ""
      : (import.meta.env.VITE_GEMINI_API_KEY ?? "").trim() ||
      (import.meta.env.VITE_GROQ_API_KEY ?? "").trim() ||
      (import.meta.env.VITE_ANTHROPIC_API_KEY ?? "").trim();
  const trimmedKey = (llmApiKey ?? "").trim() || envFallbackKey;
  const provider = detectLlmProvider(trimmedKey, preferredProvider);

  if (trimmedKey && provider === "anthropic") {
    return runClaudeMcpLoop(
      userQuery,
      mode,
      trimmedKey,
      tools,
      discoveredTools,
      onTraceUpdate
    );
  }

  if (trimmedKey && provider === "groq") {
    return runGroqMcpLoop(
      userQuery,
      mode,
      trimmedKey,
      tools,
      discoveredTools,
      onTraceUpdate
    );
  }

  if (trimmedKey && provider === "gemini") {
    return runGeminiMcpLoop(
      userQuery,
      mode,
      trimmedKey,
      tools,
      discoveredTools,
      onTraceUpdate
    );
  }

  // Try secure server-side .env keys (GEMINI_API_KEY / GROQ_API_KEY) unless fallback was forced.
  if (llmApiKey !== null && preferredProvider !== "anthropic") {
    try {
      onTraceUpdate([
        {
          id: "server-orch-1",
          methodName: "orchestrate_trip_rescue",
          argsPreview: JSON.stringify({
            user_query: userQuery,
            preferred_provider: preferredProvider,
          }),
          status: "running",
        },
      ]);
      const serverRes = (await invokeBackendTool(
        mode,
        "orchestrate_trip_rescue",
        {
          user_query: userQuery,
          preferred_provider: preferredProvider,
        }
      )) as ServerOrchestrationPayload;

      if (serverRes.used_server_llm) {
        const mappedSteps = (serverRes.steps ?? []).map((s, idx) => ({
          ...s,
          id: s.id || `step-${idx + 1}`,
        }));
        onTraceUpdate(mappedSteps);

        const serverBundle: RecoveryBundle | undefined = serverRes.bundle
          ?.flightStatus?.found
          ? {
            ...serverRes.bundle,
            transportMode: mode,
          }
          : undefined;

        const kind: OrchestratorKind = serverRes.provider?.startsWith("groq")
          ? "groq-llama-3-3-70b"
          : "gemini-2-5-flash";

        return {
          assistantText:
            serverRes.assistant_text ||
            (serverBundle ? buildDynamicSummary(serverBundle) : ""),
          bundle: serverBundle,
          orchestrator: kind,
          orchestratorModel: serverRes.model,
          discoveredTools,
          steps: mappedSteps,
        };
      }
    } catch {
      // Fall back cleanly to built-in zero-key intent planner.
    }
  }

  return runDynamicIntentPlanner(
    userQuery,
    mode,
    discoveredTools,
    onTraceUpdate
  );
}
