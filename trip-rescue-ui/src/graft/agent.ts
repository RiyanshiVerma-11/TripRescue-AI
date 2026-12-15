import Anthropic from "@anthropic-ai/sdk";
import {
  AlternateFlightPayload,
  computeCheckinWindow,
  DelayClaimPayload,
  discoverMcpTools,
  FlightStatusPayload,
  HotelCheckinPayload,
  invokeBackendTool,
  McpToolDefinition,
  RecoveryBundle,
  TraceStep,
  TransportMode,
} from "./client";

export type OrchestratorKind = "claude-opus-5-5" | "dynamic-mcp-planner";

export interface AgentRunResult {
  assistantText: string;
  bundle?: RecoveryBundle;
  orchestrator: OrchestratorKind;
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
      "Call this when the traveller needs alternate flight options or rebooking on a disrupted route. Set auto_book=false if they only ask to compare options; set auto_book=true to confirm the earliest protected seat.",
    inputSchema: {
      type: "object",
      properties: {
        origin_code: { type: "string", description: "3-letter origin IATA code (e.g. DEL)." },
        destination_code: { type: "string", description: "3-letter destination IATA code (e.g. BLR)." },
        original_flight: { type: "string", description: "Disrupted flight number (e.g. AI-505)." },
        auto_book: { type: "boolean", description: "True to confirm the earliest alternate flight." },
      },
      required: ["origin_code", "destination_code", "original_flight", "auto_book"],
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
];

const SYSTEM_PROMPT = [
  "You are TripRescue AI, an autonomous Indian flight disruption concierge.",
  "Select and invoke ONLY the TripRescue tools needed to answer the user's request:",
  "- If the user only asks for flight status or delay reason, call only check_flight_status.",
  "- If the user asks to compare alternate flights without booking, call check_flight_status and then find_alternate_flights with auto_book=false.",
  "- If the user asks only about hotel check-in, call check_flight_status and update_hotel_checkin.",
  "- If the user asks only about a DGCA compensation claim, call check_flight_status and file_delay_claim.",
  "- If the user asks to rescue or manage the whole disrupted trip (e.g. flight cancelled/delayed, rebook + hotel + claim, sab manage kar do), chain check_flight_status -> find_alternate_flights (auto_book=true) -> update_hotel_checkin (45 minutes after new arrival_time in +05:30) -> file_delay_claim.",
  "Always ground your response strictly in the JSON values returned by the tools. Reply clearly in the user's language (Hinglish or English).",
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
        `Nayi flight ${a.booked_airline} ${a.booked_flight_number} (PNR ${a.new_pnr}, ${a.seat_number}) confirm ho gayi hai — departure ${formatTimeShort(a.departure_time)}, fare difference INR ${a.fare_difference_inr}.`
      );
    } else if (a.options.length > 0) {
      const top = a.options[0];
      parts.push(
        `${a.options.length} alternate flights mile hain (earliest: ${top.airline} ${top.flight_number} at ${formatTimeShort(top.departure_time)}, fare difference INR ${top.fare_difference_inr}).`
      );
    }
  }
  if (bundle.hotelCheckin) {
    const h = bundle.hotelCheckin;
    parts.push(
      `${h.hotel_name} check-in ${formatTimeShort(h.updated_checkin)} par shift ho gaya (${h.confirmation_code}, late-fee waived).`
    );
  }
  if (bundle.delayClaim) {
    const c = bundle.delayClaim;
    parts.push(
      `DGCA claim ${c.claim_id} file ho gaya — INR ${c.eligible_amount_inr} (${c.payout_method}).`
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
  } else if (toolName === "find_alternate_flights") {
    bundle.alternateFlight = result as AlternateFlightPayload;
  } else if (toolName === "update_hotel_checkin") {
    bundle.hotelCheckin = result as HotelCheckinPayload;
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
  fileClaim: boolean;
}

function classifyPromptIntent(query: string): PlannedIntents {
  const q = query.toLowerCase();
  const asksAll =
    /\b(sab|all|manage|rescue|everything|full|rebook\s*\+|cancel ho)\b/i.test(q);
  const mentionsStatus =
    /\b(status|kya hua|kahan|delayed\?|on time|reason|check flight|check status)\b/i.test(
      q
    );
  const mentionsOptionsOnly =
    /\b(options|compare|list|without booking|sirf dekho|check alternates|available flights)\b/i.test(
      q
    );
  const mentionsAlternate =
    /\b(alternate|rebook|book another|other flight|new flight|next flight|shift flight)\b/i.test(
      q
    );
  const mentionsHotel = /\b(hotel|check-in|checkin|late arrival|stay)\b/i.test(q);
  const mentionsClaim =
    /\b(claim|refund|compensation|dgca|payout|voucher)\b/i.test(q);

  if (asksAll) {
    return {
      checkStatus: true,
      findAlternates: true,
      autoBook: true,
      updateHotel: true,
      fileClaim: true,
    };
  }

  const specificMatches = [
    mentionsAlternate || mentionsOptionsOnly,
    mentionsHotel,
    mentionsClaim,
  ].filter(Boolean).length;

  if (mentionsStatus && specificMatches === 0) {
    return {
      checkStatus: true,
      findAlternates: false,
      autoBook: false,
      updateHotel: false,
      fileClaim: false,
    };
  }

  if (specificMatches > 0) {
    return {
      checkStatus: true,
      findAlternates: mentionsAlternate || mentionsOptionsOnly,
      autoBook: mentionsAlternate && !mentionsOptionsOnly,
      updateHotel: mentionsHotel,
      fileClaim: mentionsClaim,
    };
  }

  // Default for a bare PNR, route, or disruption description is full trip rescue.
  return {
    checkStatus: true,
    findAlternates: true,
    autoBook: true,
    updateHotel: true,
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
    plan.fileClaim ? "file_delay_claim" : null,
  ].filter((name): name is string => Boolean(name));

  const steps: TraceStep[] = plannedNames.map((name, idx) => ({
    id: `step-${idx + 1}`,
    methodName: name,
    argsPreview:
      idx === 0
        ? JSON.stringify({ flight_query: userQuery })
        : `Queued dynamically from prompt intent...`,
    status: "pending",
  }));

  const emit = () => onTraceUpdate(steps.map((s) => ({ ...s })));
  emit();

  async function execPlannedStep<T>(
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

  const bundle: RecoveryBundle = { transportMode: mode };

  const flightStatus = await execPlannedStep<FlightStatusPayload>(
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
    bundle.alternateFlight = await execPlannedStep<AlternateFlightPayload>(
      "find_alternate_flights",
      {
        origin_code: flightStatus.origin_code,
        destination_code: flightStatus.destination_code,
        original_flight: flightStatus.flight_number,
        auto_book: plan.autoBook,
      }
    );
  }

  if (plan.updateHotel) {
    const baseArrival =
      bundle.alternateFlight?.arrival_time ?? flightStatus.scheduled_arrival;
    bundle.hotelCheckin = await execPlannedStep<HotelCheckinPayload>(
      "update_hotel_checkin",
      {
        hotel_booking_id: flightStatus.hotel_booking_id,
        new_checkin_time: computeCheckinWindow(baseArrival),
        reason: `${flightStatus.flight_number} ${flightStatus.status}`,
      }
    );
  }

  if (plan.fileClaim) {
    const claimType =
      flightStatus.status === "CANCELLED"
        ? "CANCELLATION_COMPENSATION"
        : "DELAY_COMPENSATION";
    bundle.delayClaim = await execPlannedStep<DelayClaimPayload>(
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

/**
 * Execute a user query dynamically:
 * - Discovers live MCP tool schemas (`tools/list`) when using MCP HTTP.
 * - Uses Anthropic Claude (`claude-opus-5-5`) tool calling when an API key is provided.
 * - Falls back automatically to the zero-key Dynamic MCP Intent Planner otherwise.
 */
export async function runDynamicTripRescue(
  userQuery: string,
  mode: TransportMode,
  anthropicApiKey: string | null,
  onTraceUpdate: (steps: TraceStep[]) => void
): Promise<AgentRunResult> {
  const { tools, discoveredTools } = await resolveToolCatalog(mode);
  const trimmedKey = anthropicApiKey?.trim() ?? "";

  if (trimmedKey) {
    return runClaudeMcpLoop(
      userQuery,
      mode,
      trimmedKey,
      tools,
      discoveredTools,
      onTraceUpdate
    );
  }

  return runDynamicIntentPlanner(
    userQuery,
    mode,
    discoveredTools,
    onTraceUpdate
  );
}
