import { FormEvent, useEffect, useRef, useState } from "react";
import {
  AnimatePresence,
  motion,
  MotionConfig,
  useScroll,
  useSpring,
} from "framer-motion";
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  ExternalLink,
  Plane,
  ReceiptIndianRupee,
  Send,
  Sparkles,
} from "lucide-react";
import {
  checkGatewayHealth,
  RecoveryBundle,
  runTripRescueChain,
  TraceStep,
  TransportMode,
} from "./graft/client";
import {
  FlightArcVisual,
  ROUTE_PREVIEWS,
  RoutePreview,
} from "./components/FlightArcVisual";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  recovery?: RecoveryBundle;
  isError?: boolean;
}

const INITIAL_TRACE: TraceStep[] = [
  {
    id: "step-1",
    methodName: "check_flight_status",
    argsPreview: "Awaiting user disruption query...",
    status: "pending",
  },
  {
    id: "step-2",
    methodName: "find_alternate_flights",
    argsPreview: "Awaiting disrupted origin and destination...",
    status: "pending",
  },
  {
    id: "step-3",
    methodName: "update_hotel_checkin",
    argsPreview: "Awaiting new arrival time...",
    status: "pending",
  },
  {
    id: "step-4",
    methodName: "file_delay_claim",
    argsPreview: "Awaiting PNR and eligibility classification...",
    status: "pending",
  },
];

const ARCHITECTURE_STEPS = [
  {
    num: "01",
    method: "check_flight_status()",
    desc: "Parses Hinglish or English input, detects PNR/route, and pulls linked flight and hotel records.",
  },
  {
    num: "02",
    method: "find_alternate_flights()",
    desc: "Finds the earliest protected seat on the route and issues an instant zero-fare-difference rebooking.",
  },
  {
    num: "03",
    method: "update_hotel_checkin()",
    desc: "Computes arrival + airport transfer buffer and updates hotel check-in with late-fee waiver.",
  },
  {
    num: "04",
    method: "file_delay_claim()",
    desc: "Files a priority DGCA compensation & refund claim for the disrupted flight and returns the claim ID.",
  },
];

const HERO_HEADLINE_WORDS = [
  "Flight",
  "cancelled?",
  "One",
  "message",
  "rescues",
  "the",
  "whole",
  "trip.",
];

const TICKER_ITEMS = [
  "DEL → BLR · AI-505 CANCELLED · Rebooked AI-807 + Chancery Pavilion shifted + INR 7,500 claim filed",
  "BOM → GOI · 6E-419 DELAYED 210m · Rebooked AI-663 + Taj Resort shifted + INR 4,000 claim filed",
  "HYD → CCU · UK-877 CANCELLED · Rebooked 6E-609 + ITC Royal Bengal shifted + INR 7,500 claim filed",
  "Python 3.13 + Graftcode Gateway :80 · Native MCP (/mcp) + Typed WebSocket SDK (/ws)",
];

function formatTimeShort(iso: string): string {
  const match = iso.match(/T(\d{2}:\d{2})/);
  return match ? match[1] : iso;
}

function buildHinglishSummary(bundle: RecoveryBundle): string {
  const { flightStatus, alternateFlight, hotelCheckin, delayClaim } = bundle;
  return [
    `Sab manage ho gaya! Aapki ${flightStatus.airline} ${flightStatus.flight_number} (${flightStatus.origin_code} → ${flightStatus.destination_code}, PNR ${flightStatus.pnr}) ${flightStatus.status} thi.`,
    alternateFlight
      ? `Nayi flight ${alternateFlight.booked_airline} ${alternateFlight.booked_flight_number} (PNR ${alternateFlight.new_pnr}, Seat ${alternateFlight.seat_number}) book ho gayi hai — departure ${formatTimeShort(alternateFlight.departure_time)}, fare difference INR ${alternateFlight.fare_difference_inr}.`
      : "",
    hotelCheckin
      ? `${hotelCheckin.hotel_name} check-in ${formatTimeShort(hotelCheckin.updated_checkin)} par shift ho gaya (${hotelCheckin.confirmation_code}, late fee waived).`
      : "",
    delayClaim
      ? `DGCA claim ${delayClaim.claim_id} file ho gaya — INR ${delayClaim.eligible_amount_inr} (${delayClaim.payout_method}).`
      : "",
  ]
    .filter(Boolean)
    .join(" ");
}

export default function App() {
  const [heroInput, setHeroInput] = useState("");
  const [deskInput, setDeskInput] = useState("");
  const [activeNav, setActiveNav] = useState<"overview" | "desk">("overview");
  const [activeRoute, setActiveRoute] = useState<RoutePreview>(ROUTE_PREVIEWS[0]);
  const [mode, setMode] = useState<TransportMode>("graft-ws");
  const [gatewayUp, setGatewayUp] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [trace, setTrace] = useState<TraceStep[]>(INITIAL_TRACE);
  const [expandedJson, setExpandedJson] = useState<Record<string, boolean>>({});
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      text: "Namaste! Apni delayed ya cancelled flight batao (jaise Delhi se Bangalore), aur main 4 Graftcode backend methods chain karke nayi flight, hotel late check-in, aur claim file kar dunga.",
    },
  ]);

  const overviewRef = useRef<HTMLElement | null>(null);
  const deskRef = useRef<HTMLElement | null>(null);

  const { scrollYProgress } = useScroll();
  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 180,
    damping: 26,
    restDelta: 0.001,
  });

  useEffect(() => {
    void checkGatewayHealth().then(setGatewayUp);
  }, []);

  function jumpToSection(target: "overview" | "desk") {
    setActiveNav(target);
    const el = target === "overview" ? overviewRef.current : deskRef.current;
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function executePrompt(text: string, fromHero = false) {
    const trimmed = text.trim();
    if (!trimmed || busy) return;

    if (fromHero) {
      setHeroInput("");
    } else {
      setDeskInput("");
    }

    setActiveNav("desk");
    deskRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });

    setBusy(true);
    setMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, role: "user", text: trimmed },
    ]);

    try {
      const bundle = await runTripRescueChain(trimmed, mode, setTrace);
      setGatewayUp(true);
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          text: buildHinglishSummary(bundle),
          recovery: bundle,
        },
      ]);
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: "assistant",
          text: `Backend se connect nahi ho paya (${detail}). Verify karo ki trip_rescue_demo container port 80 par chal raha hai.`,
          isError: true,
        },
      ]);
    } finally {
      setBusy(false);
    }
  }

  function handleHeroSubmit(e: FormEvent) {
    e.preventDefault();
    void executePrompt(
      heroInput.trim() || activeRoute.prompt,
      true
    );
  }

  function handleDeskSubmit(e: FormEvent) {
    e.preventDefault();
    void executePrompt(deskInput, false);
  }

  const completedCount = trace.filter((s) => s.status === "done").length;
  const runningIndex = trace.findIndex((s) => s.status === "running");
  const railRatio =
    runningIndex >= 0
      ? (runningIndex + 0.5) / trace.length
      : completedCount / trace.length;

  return (
    <MotionConfig reducedMotion="user">
      <motion.div className="scroll-progress" style={{ scaleX: smoothProgress }} />

      <header className="site-header">
        <div className="header-inner">
          <div className="brand-row">
            <div className="brand-emblem" aria-hidden="true">
              <Plane size={17} />
            </div>
            <div>
              <div className="brand-name">TripRescue AI</div>
              <div className="brand-tag">
                Autonomous flight disruption recovery · Graftcode Python + MCP
              </div>
            </div>
          </div>

          <nav className="nav-links" aria-label="Page sections">
            <button
              type="button"
              className={`nav-link ${activeNav === "overview" ? "active" : ""}`}
              onClick={() => jumpToSection("overview")}
            >
              Overview
              {activeNav === "overview" && (
                <motion.span
                  layoutId="nav-underline"
                  className="nav-underline"
                  transition={{ type: "spring", stiffness: 420, damping: 32 }}
                />
              )}
            </button>
            <button
              type="button"
              className={`nav-link ${activeNav === "desk" ? "active" : ""}`}
              onClick={() => jumpToSection("desk")}
            >
              Live Recovery Desk
              {activeNav === "desk" && (
                <motion.span
                  layoutId="nav-underline"
                  className="nav-underline"
                  transition={{ type: "spring", stiffness: 420, damping: 32 }}
                />
              )}
            </button>
          </nav>

          <div className="header-controls">
            <div className="transport-switch" role="group" aria-label="Transport mode">
              <button
                type="button"
                className={`transport-btn ${mode === "graft-ws" ? "active" : ""}`}
                onClick={() => setMode("graft-ws")}
                disabled={busy}
              >
                {mode === "graft-ws" && (
                  <motion.span
                    layoutId="transport-pill"
                    className="transport-pill-bg"
                    transition={{ type: "spring", stiffness: 420, damping: 30 }}
                  />
                )}
                Graft WS
              </button>
              <button
                type="button"
                className={`transport-btn ${mode === "mcp-http" ? "active" : ""}`}
                onClick={() => setMode("mcp-http")}
                disabled={busy}
              >
                {mode === "mcp-http" && (
                  <motion.span
                    layoutId="transport-pill"
                    className="transport-pill-bg"
                    transition={{ type: "spring", stiffness: 420, damping: 30 }}
                  />
                )}
                MCP HTTP
              </button>
            </div>

            <span className="status-inline">
              <span className={`status-dot ${gatewayUp ? "online" : ""}`} />
              {gatewayUp === null
                ? "Checking :80"
                : gatewayUp
                  ? "Gateway :80 Online"
                  : "Gateway :80 Offline"}
            </span>

            <a
              className="vision-link"
              href="http://localhost:80/GV"
              target="_blank"
              rel="noreferrer"
            >
              Vision
              <ExternalLink size={13} />
            </a>
          </div>
        </div>
      </header>

      <main>
        <section ref={overviewRef} id="overview" className="hero-section">
          <div>
            <motion.div
              className="hero-kicker"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4 }}
            >
              <Sparkles size={15} />
              <span>Zero REST boilerplate · 4 live MCP tools chained in real time</span>
            </motion.div>

            <h1 className="hero-title">
              {HERO_HEADLINE_WORDS.map((word, index) => (
                <motion.span
                  key={`${word}-${index}`}
                  className="hero-title-word"
                  initial={{ opacity: 0, y: 24 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: 0.48,
                    delay: 0.05 * index,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                >
                  {word}
                </motion.span>
              ))}
            </h1>

            <motion.p
              className="hero-copy"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.32 }}
            >
              When a flight gets delayed or cancelled, travellers juggle rebooking queues, hotel late check-in calls, and refund portals. Describe the disruption once in Hinglish or English — TripRescue AI chains four live Python Graftcode methods end to end.
            </motion.p>

            <motion.form
              className="hero-command-form"
              onSubmit={handleHeroSubmit}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.4 }}
            >
              <div className="hero-input-row">
                <input
                  type="text"
                  className="hero-input"
                  value={heroInput}
                  onChange={(e) => setHeroInput(e.target.value)}
                  placeholder={activeRoute.prompt}
                  aria-label="Describe your disrupted flight"
                  disabled={busy}
                />
                <button type="submit" className="hero-submit-btn" disabled={busy}>
                  {busy ? "Rescuing..." : "Rescue Trip"}
                  <ArrowRight size={15} />
                </button>
              </div>

              <div className="hero-quick-links">
                <span>Try live:</span>
                {ROUTE_PREVIEWS.map((route) => (
                  <button
                    key={route.id}
                    type="button"
                    className="inline-prompt-link"
                    disabled={busy}
                    onClick={() => {
                      setActiveRoute(route);
                      void executePrompt(route.prompt, true);
                    }}
                  >
                    {route.originCode} → {route.destCode} ({route.flightNumber})
                  </button>
                ))}
              </div>
            </motion.form>

            <motion.div
              className="hero-metrics-strip"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.55, delay: 0.5 }}
            >
              <div>
                <div className="metric-num mono">4 tools</div>
                <div className="metric-label">Chained automatically per request</div>
              </div>
              <div>
                <div className="metric-num mono">1 prompt</div>
                <div className="metric-label">Flight + hotel + DGCA claim resolved</div>
              </div>
              <div>
                <div className="metric-num mono">0 REST</div>
                <div className="metric-label">Direct Python → Graftcode MCP</div>
              </div>
            </motion.div>
          </div>

          <FlightArcVisual
            activeRoute={activeRoute}
            onSelectRoute={setActiveRoute}
            onRescueRoute={(route) => void executePrompt(route.prompt, true)}
            busy={busy}
          />
        </section>

        <div className="ticker-band" aria-label="Live disruption examples">
          <div className="ticker-track">
            {[...TICKER_ITEMS, ...TICKER_ITEMS].map((item, idx) => (
              <span key={idx} className="ticker-item mono">
                <span className="status-dot online" />
                {item}
              </span>
            ))}
          </div>
        </div>

        <section className="steps-band" aria-label="Four-step autonomous orchestration">
          <div className="band-head">
            <h2 className="band-title">How one prompt executes four backend actions</h2>
            <span className="band-sub">
              Every public method in <span className="mono">TripRescueService</span> is live over WebSocket &amp; MCP
            </span>
          </div>

          <div className="steps-columns">
            {ARCHITECTURE_STEPS.map((item, index) => (
              <motion.div
                key={item.num}
                className="step-col"
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.35 }}
                transition={{ duration: 0.4, delay: index * 0.08 }}
              >
                <div className="step-index mono">{item.num}</div>
                <div className="step-method mono">{item.method}</div>
                <p className="step-desc">{item.desc}</p>
              </motion.div>
            ))}
          </div>
        </section>

        <section ref={deskRef} id="live-desk" className="desk-section" aria-label="Live Recovery Desk">
          <div className="desk-grid">
            <div>
              <div className="desk-head-row">
                <h2 className="desk-heading">Live Recovery Desk</h2>
                <span className="desk-meta mono">
                  {mode === "graft-ws" ? "ws://localhost/ws" : "POST http://localhost:80/mcp"}
                </span>
              </div>

              <div className="desk-chips">
                {ROUTE_PREVIEWS.map((route) => (
                  <button
                    key={route.id}
                    type="button"
                    className="inline-prompt-link"
                    disabled={busy}
                    onClick={() => void executePrompt(route.prompt, false)}
                  >
                    “{route.prompt}”
                  </button>
                ))}
              </div>

              <div className="chat-stream">
                <AnimatePresence initial={false}>
                  {messages.map((msg) => (
                    <motion.div
                      key={msg.id}
                      initial={{ opacity: 0, y: 14 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
                      className={`chat-entry ${msg.role} ${msg.isError ? "error" : ""}`}
                    >
                      <div className="chat-role-label">
                        {msg.role === "user" ? "Traveller" : "TripRescue AI"}
                      </div>
                      <p className="chat-text">{msg.text}</p>

                      {msg.recovery && (
                        <motion.div
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.35, delay: 0.08 }}
                          className="outcome-strip"
                        >
                          <div className="outcome-col">
                            <div className="outcome-label">
                              <Plane size={13} />
                              Disrupted Flight
                            </div>
                            <div className="outcome-main">
                              {msg.recovery.flightStatus.airline}{" "}
                              <span className="mono">
                                {msg.recovery.flightStatus.flight_number}
                              </span>
                            </div>
                            <div className="outcome-sub">
                              <span className="signal-alert">
                                {msg.recovery.flightStatus.status}
                              </span>{" "}
                              · {msg.recovery.flightStatus.origin_code} →{" "}
                              {msg.recovery.flightStatus.destination_code}
                            </div>
                          </div>

                          {msg.recovery.alternateFlight && (
                            <div className="outcome-col">
                              <div className="outcome-label">
                                <CheckCircle2 size={13} />
                                Rebooked Flight
                              </div>
                              <div className="outcome-main">
                                {msg.recovery.alternateFlight.booked_airline}{" "}
                                <span className="mono">
                                  {msg.recovery.alternateFlight.booked_flight_number}
                                </span>
                              </div>
                              <div className="outcome-sub">
                                <span className="signal-ok">
                                  {msg.recovery.alternateFlight.new_pnr}
                                </span>{" "}
                                · Dep{" "}
                                <span className="mono">
                                  {formatTimeShort(
                                    msg.recovery.alternateFlight.departure_time
                                  )}
                                </span>{" "}
                                · {msg.recovery.alternateFlight.seat_number}
                              </div>
                            </div>
                          )}

                          {msg.recovery.hotelCheckin && (
                            <div className="outcome-col">
                              <div className="outcome-label">
                                <Building2 size={13} />
                                Hotel Shift
                              </div>
                              <div className="outcome-main">
                                {msg.recovery.hotelCheckin.hotel_name}
                              </div>
                              <div className="outcome-sub">
                                <span className="mono">
                                  {formatTimeShort(
                                    msg.recovery.hotelCheckin.updated_checkin
                                  )}
                                </span>{" "}
                                · {msg.recovery.hotelCheckin.confirmation_code} (Fee waived)
                              </div>
                            </div>
                          )}

                          {msg.recovery.delayClaim && (
                            <div className="outcome-col">
                              <div className="outcome-label">
                                <ReceiptIndianRupee size={13} />
                                DGCA Claim
                              </div>
                              <div className="outcome-main mono">
                                {msg.recovery.delayClaim.claim_id} · INR{" "}
                                {msg.recovery.delayClaim.eligible_amount_inr}
                              </div>
                              <div className="outcome-sub">
                                {msg.recovery.delayClaim.estimated_settlement} ·{" "}
                                {msg.recovery.delayClaim.status}
                              </div>
                            </div>
                          )}
                        </motion.div>
                      )}
                    </motion.div>
                  ))}
                </AnimatePresence>
              </div>

              <form className="desk-composer" onSubmit={handleDeskSubmit}>
                <input
                  type="text"
                  className="desk-input"
                  value={deskInput}
                  onChange={(e) => setDeskInput(e.target.value)}
                  placeholder="Type your disrupted flight (e.g. Meri Delhi se Bangalore wali flight cancel ho gayi, sab manage kar do)"
                  disabled={busy}
                />
                <button
                  type="submit"
                  className="hero-submit-btn"
                  disabled={busy || !deskInput.trim()}
                >
                  <Send size={14} />
                  {busy ? "Running..." : "Send"}
                </button>
              </form>
            </div>

            <aside className="chain-rail" aria-label="Live method chain trace">
              <div className="desk-head-row">
                <h2 className="desk-heading">Live Method Chain</h2>
                <span className="desk-meta mono">
                  {completedCount}/{trace.length} completed
                </span>
              </div>

              <div className="timeline">
                <div className="timeline-track" />
                <motion.div
                  className="timeline-fill"
                  animate={{ scaleY: railRatio }}
                  transition={{ type: "spring", stiffness: 220, damping: 28 }}
                />

                {trace.map((step) => {
                  const showRaw = Boolean(expandedJson[step.id]);
                  return (
                    <div key={step.id} className={`timeline-item ${step.status}`}>
                      <span className="timeline-node" />

                      <div className="timeline-top">
                        <span className="timeline-fn mono">{step.methodName}()</span>
                        <span className="timeline-state mono">
                          {step.status === "pending" && "Pending"}
                          {step.status === "running" && "Running"}
                          {step.status === "done" && `${step.durationMs ?? 0} ms`}
                          {step.status === "error" && "Error"}
                        </span>
                      </div>

                      <div className="timeline-args mono">{step.argsPreview}</div>

                      {step.result !== undefined && (
                        <>
                          <div className="timeline-summary">
                            {typeof step.result === "object" &&
                            step.result !== null &&
                            "summary" in step.result
                              ? String((step.result as { summary: unknown }).summary)
                              : JSON.stringify(step.result)}
                          </div>
                          <button
                            type="button"
                            className="json-toggle-btn"
                            onClick={() =>
                              setExpandedJson((prev) => ({
                                ...prev,
                                [step.id]: !prev[step.id],
                              }))
                            }
                          >
                            {showRaw ? "Hide JSON response" : "Inspect JSON response"}
                          </button>
                          {showRaw && (
                            <pre className="json-raw mono">
                              {JSON.stringify(step.result, null, 2)}
                            </pre>
                          )}
                        </>
                      )}

                      {step.error && (
                        <div className="timeline-summary signal-alert">{step.error}</div>
                      )}
                    </div>
                  );
                })}
              </div>
            </aside>
          </div>
        </section>
      </main>
    </MotionConfig>
  );
}
