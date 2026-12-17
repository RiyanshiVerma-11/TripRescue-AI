import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowUpRight,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  Download,
  Play,
  Plane,
  ReceiptIndianRupee,
  ShieldAlert,
} from "lucide-react";
import { ROUTE_PREVIEWS, RoutePreview } from "../data/routes";
import {
  downloadRecoveryPassHtml,
  formatRecoverySummaryText,
  routePreviewToPassData,
} from "../utils/recoveryActions";

interface FlightArcVisualProps {
  activeRoute: RoutePreview;
  onSelectRoute: (route: RoutePreview) => void;
  onLaunchScenario: (route: RoutePreview) => void;
}

type HitlState = "idle" | "awaiting" | "approved" | "cancelled";

interface TraceEntry {
  id: string;
  tool: string;
  latency: string;
  status: "200 OK" | "NEEDS OK" | "CANCELLED" | "QUEUED";
  request: Record<string, unknown>;
  response: Record<string, unknown>;
}

const SIMULATION_LABELS = [
  "Checking disruption & linked hotel",
  "Locking alternate seat",
  "Shifting hotel check-in (+45m)",
  "Submitting DGCA priority claim",
];

function buildTraceEntries(
  route: RoutePreview,
  altIndex: number,
  hitlState: HitlState
): TraceEntry[] {
  const chosenAlt =
    route.alternateOptions[altIndex] ?? route.alternateOptions[0];
  const blockedByHitl =
    Boolean(route.requiresHitlApproval) && hitlState !== "approved";

  return [
    {
      id: "check_flight_status",
      tool: "check_flight_status",
      latency: "142ms",
      status: "200 OK",
      request: {
        pnr: route.pnr,
        flight_number: route.flightNumber,
        corridor: `${route.originCode}-${route.destCode}`,
      },
      response: {
        status: route.statusLabel.toUpperCase(),
        reason: route.disruptionReason,
        hotel_booking_id: route.hotelBookingId,
      },
    },
    {
      id: "find_alternate_flights",
      tool: "find_alternate_flights",
      latency: "168ms",
      status: blockedByHitl
        ? hitlState === "cancelled"
          ? "CANCELLED"
          : "NEEDS OK"
        : "200 OK",
      request: {
        origin: route.originCode,
        destination: route.destCode,
        prefer_zero_waiver: true,
        auto_book: !route.requiresHitlApproval,
      },
      response: blockedByHitl
        ? {
            zero_waiver_seats: 0,
            proposed_flight: chosenAlt.flightNumber,
            fare_diff: chosenAlt.fareDiffLabel,
            needs_confirmation: true,
          }
        : {
            selected_flight: chosenAlt.flightNumber,
            departure: chosenAlt.departure,
            arrival: chosenAlt.arrival,
            fare_diff: chosenAlt.fareDiffLabel,
            new_pnr: route.rebookPnr,
          },
    },
    {
      id: "update_hotel_checkin",
      tool: "update_hotel_checkin",
      latency: blockedByHitl ? "--" : "119ms",
      status: blockedByHitl ? "QUEUED" : "200 OK",
      request: {
        hotel_booking_id: route.hotelBookingId,
        flight_arrival: chosenAlt.arrival,
        buffer_minutes: 45,
      },
      response: blockedByHitl
        ? { state: "paused_until_flight_approval" }
        : {
            hotel: route.hotelName,
            new_checkin_eta: chosenAlt.hotelCheckinTime,
            late_fee_waived: true,
            waiver_code: route.hotelCode,
          },
    },
    {
      id: "file_delay_claim",
      tool: "file_delay_claim",
      latency: blockedByHitl ? "--" : "134ms",
      status: blockedByHitl ? "QUEUED" : "200 OK",
      request: {
        pnr: route.pnr,
        disruption: route.statusLabel,
        regulation: "DGCA_CAR_S3_SM_PIV",
      },
      response: blockedByHitl
        ? { state: "queued_behind_step_2" }
        : {
            claim_id: route.claimId,
            claim_type: route.claimType,
            estimated_payout: route.claimAmount,
          },
    },
  ];
}

/**
 * Interactive frosted-glass aviation boarding pass & alternate-flight simulator.
 * Supports 4 live corridors including Human-in-the-Loop approval, MCP trace
 * inspection, WhatsApp summary export, and printable Recovery Pass download.
 */
export function FlightArcVisual({
  activeRoute,
  onSelectRoute,
  onLaunchScenario,
}: FlightArcVisualProps) {
  const [selectedOptionIndex, setSelectedOptionIndex] = useState(0);
  const [simStep, setSimStep] = useState<number>(4);
  const [simRunning, setSimRunning] = useState(false);
  const [hitlState, setHitlState] = useState<HitlState>("approved");
  const [traceOpen, setTraceOpen] = useState(false);
  const [expandedTraceId, setExpandedTraceId] = useState<string>(
    "find_alternate_flights"
  );
  const [copiedSummary, setCopiedSummary] = useState(false);

  useEffect(() => {
    setSelectedOptionIndex(0);
    setSimRunning(false);
    setCopiedSummary(false);

    if (activeRoute.requiresHitlApproval) {
      setSimStep(1);
      setHitlState("awaiting");
    } else {
      setSimStep(4);
      setHitlState("approved");
    }
  }, [activeRoute.id, activeRoute.requiresHitlApproval]);

  useEffect(() => {
    if (!simRunning) return;

    if (
      activeRoute.requiresHitlApproval &&
      simStep === 1 &&
      hitlState !== "approved"
    ) {
      setSimRunning(false);
      setHitlState("awaiting");
      return;
    }

    if (simStep >= 4) {
      setSimRunning(false);
      return;
    }

    const timer = window.setTimeout(() => {
      setSimStep((prev) => prev + 1);
    }, 460);

    return () => window.clearTimeout(timer);
  }, [simRunning, simStep, activeRoute.requiresHitlApproval, hitlState]);

  function startPreviewSimulation() {
    if (activeRoute.requiresHitlApproval) {
      setHitlState("idle");
    }
    setSimStep(0);
    setSimRunning(true);
  }

  function handleApproveHitl() {
    setHitlState("approved");
    setSimStep(2);
    setSimRunning(true);
  }

  function handleCancelHitl() {
    setSimRunning(false);
    setSimStep(1);
    setHitlState("cancelled");
  }

  const chosenAlt =
    activeRoute.alternateOptions[selectedOptionIndex] ??
    activeRoute.alternateOptions[0];

  const isHitlBlocked =
    Boolean(activeRoute.requiresHitlApproval) && hitlState !== "approved";

  const hitlPromptMessage =
    selectedOptionIndex === 0 && activeRoute.hitlPrompt
      ? activeRoute.hitlPrompt
      : `Free replacement seats are sold out. Book ${chosenAlt.airline} ${chosenAlt.flightNumber} (${chosenAlt.fareDiffLabel}) to continue?`;

  const traceEntries = buildTraceEntries(
    activeRoute,
    selectedOptionIndex,
    hitlState
  );

  async function handleCopyWhatsappSummary() {
    const text = formatRecoverySummaryText(
      routePreviewToPassData(activeRoute, selectedOptionIndex)
    );
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const helper = document.createElement("textarea");
      helper.value = text;
      helper.setAttribute("readonly", "");
      helper.style.position = "absolute";
      helper.style.left = "-9999px";
      document.body.appendChild(helper);
      helper.select();
      document.execCommand("copy");
      document.body.removeChild(helper);
    }
    setCopiedSummary(true);
    window.setTimeout(() => setCopiedSummary(false), 2200);
  }

  function handleDownloadRecoveryPass() {
    downloadRecoveryPassHtml(
      routePreviewToPassData(activeRoute, selectedOptionIndex)
    );
  }

  return (
    <div
      className="boarding-card glass-boarding-card"
      aria-label="Interactive disruption recovery simulator"
    >
      <div className="boarding-top-bar">
        <div
          className="boarding-tabs"
          role="tablist"
          aria-label="Sample disrupted corridors"
        >
          {ROUTE_PREVIEWS.map((route) => {
            const isActive = route.id === activeRoute.id;
            return (
              <button
                key={route.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                className={`boarding-tab ${isActive ? "active" : ""}`}
                onClick={() => onSelectRoute(route)}
              >
                <span className="mono">
                  {route.originCode} → {route.destCode}
                </span>
                <span className="boarding-tab-sub">{route.flightNumber}</span>
                {isActive && (
                  <motion.span
                    layoutId="boarding-tab-indicator"
                    className="boarding-tab-indicator"
                    transition={{ type: "spring", stiffness: 420, damping: 32 }}
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="boarding-meta-row">
        <span className="boarding-pnr mono">PNR {activeRoute.pnr}</span>
        <button
          type="button"
          className={`boarding-trace-btn ${traceOpen ? "active" : ""}`}
          onClick={() => setTraceOpen((prev) => !prev)}
          aria-expanded={traceOpen}
        >
          <Code2 size={13} />
          <span>{traceOpen ? "Hide Live Trace" : "View Live Trace"}</span>
        </button>
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={activeRoute.id}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
          className="boarding-body"
        >
          <div className="boarding-airports">
            <div>
              <div className="airport-code mono">{activeRoute.originCode}</div>
              <div className="airport-city">{activeRoute.originCity}</div>
            </div>

            <div
              className={`disruption-badge ${
                activeRoute.isCancelled ? "cancelled" : "delayed"
              }`}
            >
              <span
                className={`status-dot ${
                  activeRoute.isCancelled ? "alert" : "warn"
                }`}
              />
              <span className="mono">
                {activeRoute.flightNumber} · {activeRoute.statusLabel}
              </span>
            </div>

            <div className="airport-right">
              <div className="airport-code mono">{activeRoute.destCode}</div>
              <div className="airport-city">{activeRoute.destCity}</div>
            </div>
          </div>

          <div className="arc-svg-wrap" aria-hidden="true">
            <svg viewBox="0 0 460 104" fill="none" className="arc-svg">
              <defs>
                <linearGradient id="landingFlightArc" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#fb7185" />
                  <stop offset="50%" stopColor="#60a5fa" />
                  <stop offset="100%" stopColor="#34d399" />
                </linearGradient>
              </defs>
              <path
                d="M 24 84 Q 230 8 436 84"
                stroke="rgba(255,255,255,0.22)"
                strokeWidth="2"
                strokeDasharray="5 6"
              />
              <motion.path
                d="M 24 84 Q 230 8 436 84"
                stroke="url(#landingFlightArc)"
                strokeWidth="3"
                strokeLinecap="round"
                initial={{ pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ duration: 0.85, ease: [0.22, 1, 0.36, 1] }}
              />
              <circle cx="24" cy="84" r="5" fill="#fb7185" />
              <circle cx="436" cy="84" r="5" fill="#34d399" />
            </svg>

            <motion.div
              className="arc-plane-badge"
              initial={{ left: "7%", top: "74%", opacity: 0 }}
              animate={{ left: "50%", top: "20%", opacity: 1 }}
              transition={{ duration: 0.85, ease: [0.22, 1, 0.36, 1] }}
            >
              <Plane size={15} />
            </motion.div>
          </div>

          {/* Interactive Alternate Flight Switcher */}
          <div className="alt-flight-picker">
            <div className="alt-picker-head">
              <span>Test alternate flight arrival &amp; hotel sync:</span>
              <button
                type="button"
                className="sim-replay-btn"
                onClick={startPreviewSimulation}
              >
                <Play size={11} />
                <span>{simRunning ? "Simulating..." : "Replay 4-step sync"}</span>
              </button>
            </div>
            <div
              className="alt-picker-pills"
              role="group"
              aria-label="Select alternate flight option"
            >
              {activeRoute.alternateOptions.map((opt, idx) => {
                const active = idx === selectedOptionIndex;
                return (
                  <button
                    key={opt.flightNumber}
                    type="button"
                    className={`alt-pill ${active ? "active" : ""}`}
                    onClick={() => setSelectedOptionIndex(idx)}
                  >
                    <span className="mono">{opt.flightNumber}</span>
                    <span>{opt.departure}</span>
                    <span className="alt-pill-fare">{opt.fareDiffLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 4-Step Live Progress Strip */}
          <div
            className="sim-progress-strip"
            aria-label="Recovery steps status"
          >
            {SIMULATION_LABELS.map((label, idx) => {
              const done = simStep > idx;
              const waitingHitl =
                activeRoute.requiresHitlApproval &&
                idx === 1 &&
                hitlState === "awaiting";
              const cancelledHitl =
                activeRoute.requiresHitlApproval &&
                idx === 1 &&
                hitlState === "cancelled";
              const active = (simRunning && simStep === idx) || waitingHitl;

              return (
                <div
                  key={label}
                  className={`sim-step-chip ${
                    done
                      ? "done"
                      : cancelledHitl
                        ? "cancelled"
                        : active
                          ? "active"
                          : ""
                  }`}
                  title={label}
                >
                  <span className="sim-step-icon">
                    {done ? <Check size={10} /> : idx + 1}
                  </span>
                  <span className="sim-step-name">{label.split(" ")[0]}</span>
                </div>
              );
            })}
          </div>

          {/* Human-in-the-Loop Approval Banner */}
          {activeRoute.requiresHitlApproval && hitlState === "awaiting" && (
            <div
              className="hitl-prompt-box"
              role="region"
              aria-label="Human-in-the-loop flight approval"
            >
              <div className="hitl-prompt-head">
                <ShieldAlert size={15} className="hitl-alert-icon" />
                <span>Free replacement seats are full — confirm a paid option</span>
              </div>
              <p className="hitl-prompt-text">{hitlPromptMessage}</p>
              <div className="hitl-prompt-actions">
                <button
                  type="button"
                  className="hitl-approve-btn"
                  onClick={handleApproveHitl}
                >
                  <Check size={13} />
                  <span>Confirm &amp; Continue</span>
                </button>
                <button
                  type="button"
                  className="hitl-cancel-btn"
                  onClick={handleCancelHitl}
                >
                  <span>Cancel</span>
                </button>
              </div>
            </div>
          )}

          {activeRoute.requiresHitlApproval && hitlState === "cancelled" && (
            <div className="hitl-cancelled-box">
              <span>
                Paid flight option declined — hotel check-in and claim are paused until you pick a flight.
              </span>
              <button
                type="button"
                className="hitl-reopen-btn"
                onClick={() => setHitlState("awaiting")}
              >
                Choose flight again
              </button>
            </div>
          )}

          {/* Toggleable Live Graftcode MCP Trace Drawer */}
          {traceOpen && (
            <div
              className="mcp-trace-drawer"
              role="region"
              aria-label="Live Python 3.13 Graftcode Gateway MCP trace"
            >
              <div className="mcp-trace-head">
                <span className="mono">
                  Python 3.13 · Graftcode Gateway (/mcp)
                </span>
                <span className="mcp-trace-badge mono">4 RPC tools</span>
              </div>
              <div className="mcp-trace-list">
                {traceEntries.map((entry) => {
                  const isExpanded = expandedTraceId === entry.id;
                  return (
                    <div key={entry.id} className="mcp-trace-item">
                      <button
                        type="button"
                        className="mcp-trace-row"
                        onClick={() =>
                          setExpandedTraceId((prev) =>
                            prev === entry.id ? "" : entry.id
                          )
                        }
                        aria-expanded={isExpanded}
                      >
                        <span className="mcp-trace-row-left">
                          {isExpanded ? (
                            <ChevronDown size={13} />
                          ) : (
                            <ChevronRight size={13} />
                          )}
                          <span className="mono mcp-trace-fn">
                            {entry.tool}()
                          </span>
                        </span>
                        <span className="mcp-trace-row-right">
                          <span
                            className={`mono mcp-status-pill ${
                              entry.status === "200 OK"
                                ? "ok"
                                : entry.status === "QUEUED"
                                  ? "queued"
                                  : "warn"
                            }`}
                          >
                            {entry.status}
                          </span>
                          <span className="mono mcp-latency-pill">
                            {entry.latency}
                          </span>
                        </span>
                      </button>

                      {isExpanded && (
                        <div className="mcp-trace-json mono">
                          <div className="mcp-json-block">
                            <span className="mcp-json-tag">REQ</span>
                            <pre>{JSON.stringify(entry.request, null, 2)}</pre>
                          </div>
                          <div className="mcp-json-block">
                            <span className="mcp-json-tag res">RES</span>
                            <pre>{JSON.stringify(entry.response, null, 2)}</pre>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="boarding-perforation" aria-hidden="true">
            <span className="notch notch-left" />
            <span className="perforation-line" />
            <span className="notch notch-right" />
          </div>

          <div className="boarding-outcomes">
            <div className="boarding-outcome">
              <div className="outcome-k">
                <CheckCircle2 size={14} />
                <span>Selected rebooking</span>
              </div>
              <div className="outcome-v mono">
                {isHitlBlocked
                  ? `${chosenAlt.flightNumber} · Hold`
                  : `${chosenAlt.flightNumber} · ${chosenAlt.departure}`}
              </div>
              <div className="outcome-s">
                {isHitlBlocked
                  ? `Waiting for your confirmation (${chosenAlt.fareDiffLabel})`
                  : `Arrives ${chosenAlt.arrival} · ${chosenAlt.fareDiffLabel}`}
              </div>
            </div>

            <div className="boarding-outcome">
              <div className="outcome-k">
                <Building2 size={14} />
                <span>Hotel Sync</span>
              </div>
              <div className="outcome-v">
                {activeRoute.hotelName.split(",")[0]}
              </div>
              <div className="outcome-s">
                {isHitlBlocked
                  ? "Updates once you confirm a flight"
                  : `Shifted to ${chosenAlt.hotelCheckinTime} (${activeRoute.hotelCode})`}
              </div>
            </div>

            <div className="boarding-outcome">
              <div className="outcome-k">
                <ReceiptIndianRupee size={14} />
                <span>DGCA filing</span>
              </div>
              <div className="outcome-v mono">{activeRoute.claimAmount}</div>
              <div className="outcome-s">
                {isHitlBlocked
                  ? "Submits after flight confirmation"
                  : `${activeRoute.claimId} · Priority`}
              </div>
            </div>
          </div>

          {/* 1-Tap Recovery Pack Export Actions */}
          <div className="pack-export-row">
            <button
              type="button"
              className="pack-export-btn"
              onClick={handleCopyWhatsappSummary}
            >
              {copiedSummary ? <Check size={13} /> : <Copy size={13} />}
              <span>
                {copiedSummary ? "Copied" : "Copy WhatsApp Summary"}
              </span>
            </button>
            <button
              type="button"
              className="pack-export-btn"
              onClick={handleDownloadRecoveryPass}
            >
              <Download size={13} />
              <span>Download Recovery Pass</span>
            </button>
          </div>

          <div className="boarding-footer">
            <button
              type="button"
              className="boarding-launch-btn"
              onClick={() => onLaunchScenario(activeRoute)}
            >
              <span>Run {activeRoute.flightNumber} live in Recovery Desk</span>
              <ArrowUpRight size={15} />
            </button>
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
