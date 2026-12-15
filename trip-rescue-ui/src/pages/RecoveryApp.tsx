import { FormEvent, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  ArrowLeft,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  ExternalLink,
  History,
  Menu,
  PanelRightClose,
  PanelRightOpen,
  Plane,
  Plus,
  ReceiptIndianRupee,
  RefreshCw,
  RotateCcw,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import {
  checkGatewayHealth,
  RecoveryBundle,
  runTripRescueChain,
  TraceStep,
  TransportMode,
} from "../graft/client";
import { ROUTE_PREVIEWS } from "../data/routes";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  timestamp: string;
  recovery?: RecoveryBundle;
  isError?: boolean;
  retryQuery?: string;
}

interface RescueSessionRecord {
  id: string;
  query: string;
  routeLabel: string;
  newPnr: string;
  claimId: string;
  timestamp: string;
  bundle: RecoveryBundle;
}

interface RecoveryAppProps {
  gatewayUp: boolean | null;
  onGatewayStatusChange: (up: boolean) => void;
  pendingPrompt: string | null;
  onConsumePendingPrompt: () => void;
  onNavigateLanding: () => void;
}

const INITIAL_TRACE: TraceStep[] = [
  {
    id: "step-1",
    methodName: "check_flight_status",
    argsPreview: "Awaiting disruption query...",
    status: "pending",
  },
  {
    id: "step-2",
    methodName: "find_alternate_flights",
    argsPreview: "Awaiting disrupted origin & destination...",
    status: "pending",
  },
  {
    id: "step-3",
    methodName: "update_hotel_checkin",
    argsPreview: "Awaiting alternate arrival timestamp...",
    status: "pending",
  },
  {
    id: "step-4",
    methodName: "file_delay_claim",
    argsPreview: "Awaiting PNR & claim classification...",
    status: "pending",
  },
];

const WELCOME_MESSAGE: ChatMessage = {
  id: "welcome",
  role: "assistant",
  timestamp: "Ready",
  text: "Namaste! Apni delayed ya cancelled flight batao (Hinglish, English, flight number, ya PNR jaise DEL882), aur main 4 Graftcode backend methods chain karke nayi flight, hotel late check-in, aur DGCA claim submit kar dunga.",
};

function formatTimeShort(iso: string): string {
  const match = iso.match(/T(\d{2}:\d{2})/);
  return match ? match[1] : iso;
}

function nowLabel(): string {
  return new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function buildHinglishSummary(bundle: RecoveryBundle): string {
  const { flightStatus, alternateFlight, hotelCheckin, delayClaim } = bundle;
  return [
    `Sab manage ho gaya! Aapki ${flightStatus.airline} ${flightStatus.flight_number} (${flightStatus.origin_code} → ${flightStatus.destination_code}, PNR ${flightStatus.pnr}) ${flightStatus.status} thi.`,
    alternateFlight
      ? `Nayi flight ${alternateFlight.booked_airline} ${alternateFlight.booked_flight_number} (PNR ${alternateFlight.new_pnr}, Seat ${alternateFlight.seat_number}) confirm ho gayi hai — departure ${formatTimeShort(alternateFlight.departure_time)}, fare difference INR ${alternateFlight.fare_difference_inr}.`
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

function formatBundleClipboardText(bundle: RecoveryBundle): string {
  const lines = [
    `TripRescue AI — Recovery Summary`,
    `Disrupted Flight: ${bundle.flightStatus.airline} ${bundle.flightStatus.flight_number} (${bundle.flightStatus.origin_code} -> ${bundle.flightStatus.destination_code}, PNR ${bundle.flightStatus.pnr}) [${bundle.flightStatus.status}]`,
  ];
  if (bundle.alternateFlight) {
    lines.push(
      `Rebooked Flight: ${bundle.alternateFlight.booked_airline} ${bundle.alternateFlight.booked_flight_number} | PNR ${bundle.alternateFlight.new_pnr} | Dep ${formatTimeShort(bundle.alternateFlight.departure_time)} | ${bundle.alternateFlight.seat_number} | Fare Diff INR ${bundle.alternateFlight.fare_difference_inr}`
    );
  }
  if (bundle.hotelCheckin) {
    lines.push(
      `Hotel Late Check-in: ${bundle.hotelCheckin.hotel_name} (${bundle.hotelCheckin.hotel_booking_id}) | Updated ${formatTimeShort(bundle.hotelCheckin.updated_checkin)} | Code ${bundle.hotelCheckin.confirmation_code} (Fee Waived)`
    );
  }
  if (bundle.delayClaim) {
    lines.push(
      `DGCA Claim: ${bundle.delayClaim.claim_id} | INR ${bundle.delayClaim.eligible_amount_inr} | ${bundle.delayClaim.payout_method} | ${bundle.delayClaim.estimated_settlement}`
    );
  }
  return lines.join("\n");
}

export function RecoveryApp({
  gatewayUp,
  onGatewayStatusChange,
  pendingPrompt,
  onConsumePendingPrompt,
  onNavigateLanding,
}: RecoveryAppProps) {
  const [composerInput, setComposerInput] = useState("");
  const [mode, setMode] = useState<TransportMode>("graft-ws");
  const [busy, setBusy] = useState(false);
  const [checkingHealth, setCheckingHealth] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([WELCOME_MESSAGE]);
  const [trace, setTrace] = useState<TraceStep[]>(INITIAL_TRACE);
  const [expandedJson, setExpandedJson] = useState<Record<string, boolean>>({});
  const [expandedOptions, setExpandedOptions] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showTrace, setShowTrace] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.innerWidth >= 1120 : true
  );
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [history, setHistory] = useState<RescueSessionRecord[]>(() => {
    try {
      const saved = sessionStorage.getItem("triprescue_session_history");
      return saved ? (JSON.parse(saved) as RescueSessionRecord[]) : [];
    } catch {
      return [];
    }
  });

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const consumedPromptRef = useRef<string | null>(null);

  useEffect(() => {
    try {
      sessionStorage.setItem("triprescue_session_history", JSON.stringify(history));
    } catch {
      // Ignore storage quota errors.
    }
  }, [history]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMobileSidebarOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, busy]);

  async function refreshGatewayHealth() {
    setCheckingHealth(true);
    const up = await checkGatewayHealth();
    onGatewayStatusChange(up);
    setCheckingHealth(false);
  }

  async function copyText(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(key);
      window.setTimeout(() => {
        setCopiedId((current) => (current === key ? null : current));
      }, 1800);
    } catch {
      // Clipboard unavailable in restricted browser context.
    }
  }

  async function executePrompt(rawText: string) {
    const trimmed = rawText.trim();
    if (!trimmed || busy) return;

    setComposerInput("");
    setMobileSidebarOpen(false);
    setBusy(true);

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      text: trimmed,
      timestamp: nowLabel(),
    };
    setMessages((prev) => [...prev, userMsg]);

    try {
      const bundle = await runTripRescueChain(trimmed, mode, setTrace);
      onGatewayStatusChange(true);

      const assistantMsg: ChatMessage = {
        id: `a-${Date.now()}`,
        role: "assistant",
        text: buildHinglishSummary(bundle),
        timestamp: nowLabel(),
        recovery: bundle,
      };
      setMessages((prev) => [...prev, assistantMsg]);

      setHistory((prev) => [
        {
          id: `hist-${Date.now()}`,
          query: trimmed,
          routeLabel: `${bundle.flightStatus.origin_code} → ${bundle.flightStatus.destination_code} · ${bundle.flightStatus.flight_number}`,
          newPnr: bundle.alternateFlight?.new_pnr ?? bundle.flightStatus.pnr,
          claimId: bundle.delayClaim?.claim_id ?? "",
          timestamp: nowLabel(),
          bundle,
        },
        ...prev.slice(0, 9),
      ]);
    } catch (err) {
      onGatewayStatusChange(false);
      const detail = err instanceof Error ? err.message : String(err);
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: "assistant",
          timestamp: nowLabel(),
          text: `Backend se connect nahi ho paya (${detail}). Verify karo ki trip_rescue_demo service port 80 par chal rahi hai.`,
          isError: true,
          retryQuery: trimmed,
        },
      ]);
    } finally {
      setBusy(false);
      window.setTimeout(() => inputRef.current?.focus(), 60);
    }
  }

  useEffect(() => {
    if (pendingPrompt && consumedPromptRef.current !== pendingPrompt) {
      consumedPromptRef.current = pendingPrompt;
      onConsumePendingPrompt();
      void executePrompt(pendingPrompt);
    }
  }, [pendingPrompt, onConsumePendingPrompt]);

  function handleComposerSubmit(e: FormEvent) {
    e.preventDefault();
    void executePrompt(composerInput);
  }

  function handleNewChat() {
    if (busy) return;
    setMessages([WELCOME_MESSAGE]);
    setTrace(INITIAL_TRACE.map((step) => ({ ...step })));
    setExpandedJson({});
    setExpandedOptions({});
    inputRef.current?.focus();
  }

  function loadHistoryRecord(item: RescueSessionRecord) {
    if (busy) return;
    setMobileSidebarOpen(false);
    setMessages([
      WELCOME_MESSAGE,
      {
        id: `u-hist-${item.id}`,
        role: "user",
        text: item.query,
        timestamp: item.timestamp,
      },
      {
        id: `a-hist-${item.id}`,
        role: "assistant",
        text: buildHinglishSummary(item.bundle),
        timestamp: item.timestamp,
        recovery: item.bundle,
      },
    ]);
  }

  const completedCount = trace.filter((s) => s.status === "done").length;
  const activeStep = trace.find((s) => s.status === "running");
  const runningIndex = trace.findIndex((s) => s.status === "running");
  const railRatio =
    runningIndex >= 0
      ? (runningIndex + 0.5) / trace.length
      : completedCount / trace.length;

  const hasUserMessages = messages.some((m) => m.role === "user");

  return (
    <div className="app-shell">
      {/* Dedicated App Top Bar */}
      <header className="app-topbar">
        <div className="app-topbar-left">
          <button
            type="button"
            className="mobile-menu-btn"
            aria-label="Open scenarios sidebar"
            onClick={() => setMobileSidebarOpen(true)}
          >
            <Menu size={18} />
          </button>

          <button
            type="button"
            className="back-home-btn"
            onClick={onNavigateLanding}
            title="Return to TripRescue AI landing page"
          >
            <ArrowLeft size={15} />
            <span>Home</span>
          </button>

          <span className="topbar-divider" aria-hidden="true" />

          <div className="app-brand">
            <span className="app-brand-dot" aria-hidden="true">
              <Plane size={14} />
            </span>
            <span className="app-brand-name">Recovery Desk</span>
            <span className="app-brand-env mono">:80</span>
          </div>
        </div>

        <div className="app-topbar-right">
          <button
            type="button"
            className="topbar-new-btn"
            onClick={handleNewChat}
            disabled={busy}
          >
            <Plus size={14} />
            <span>New Rescue</span>
          </button>

          <div className="transport-switch" role="group" aria-label="Backend transport">
            <button
              type="button"
              className={`transport-btn ${mode === "graft-ws" ? "active" : ""}`}
              onClick={() => setMode("graft-ws")}
              disabled={busy}
            >
              {mode === "graft-ws" && (
                <motion.span
                  layoutId="app-transport-pill"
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
                  layoutId="app-transport-pill"
                  className="transport-pill-bg"
                  transition={{ type: "spring", stiffness: 420, damping: 30 }}
                />
              )}
              MCP HTTP
            </button>
          </div>

          <button
            type="button"
            className="gateway-status-btn"
            onClick={() => void refreshGatewayHealth()}
            title="Click to recheck Graftcode Gateway health"
          >
            <span className={`status-dot ${gatewayUp ? "online" : ""}`} />
            <span className="gateway-status-text">
              {checkingHealth
                ? "Checking..."
                : gatewayUp === null
                  ? "Checking :80"
                  : gatewayUp
                    ? "Gateway :80 Online"
                    : "Gateway :80 Offline"}
            </span>
            <RefreshCw size={12} className={checkingHealth ? "spin" : ""} />
          </button>

          <a
            className="topbar-vision-link"
            href="http://localhost:80/GV"
            target="_blank"
            rel="noreferrer"
          >
            <span>Vision</span>
            <ExternalLink size={13} />
          </a>

          <button
            type="button"
            className={`trace-toggle-btn ${showTrace ? "active" : ""}`}
            onClick={() => setShowTrace((v) => !v)}
            aria-expanded={showTrace}
          >
            {showTrace ? <PanelRightClose size={15} /> : <PanelRightOpen size={15} />}
            <span>Trace</span>
            <span className="trace-count mono">
              {completedCount}/{trace.length}
            </span>
          </button>
        </div>
      </header>

      {/* Main 3-Zone App Body */}
      <div className={`app-workspace ${showTrace ? "with-trace" : "without-trace"}`}>
        {/* Left Sidebar */}
        <aside className={`app-sidebar ${mobileSidebarOpen ? "open" : ""}`}>
          <div className="sidebar-mobile-head">
            <span>Scenarios &amp; History</span>
            <button
              type="button"
              className="icon-close-btn"
              onClick={() => setMobileSidebarOpen(false)}
              aria-label="Close sidebar"
            >
              <X size={16} />
            </button>
          </div>

          <div className="sidebar-section">
            <div className="sidebar-section-title">Quick-launch disruptions</div>
            <div className="sidebar-scenarios">
              {ROUTE_PREVIEWS.map((route) => (
                <button
                  key={route.id}
                  type="button"
                  className="sidebar-scenario-btn"
                  disabled={busy}
                  onClick={() => void executePrompt(route.prompt)}
                >
                  <div className="sidebar-scenario-top">
                    <span className="mono">
                      {route.originCode} → {route.destCode}
                    </span>
                    <span
                      className={`mini-status ${
                        route.isCancelled ? "mini-cancelled" : "mini-delayed"
                      }`}
                    >
                      {route.flightNumber}
                    </span>
                  </div>
                  <div className="sidebar-scenario-sub">
                    PNR {route.pnr} · {route.statusLabel}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="sidebar-section">
            <div className="sidebar-section-title">
              <History size={13} />
              <span>Session rescues ({history.length})</span>
            </div>
            {history.length === 0 ? (
              <p className="sidebar-empty-note">
                Completed trip recoveries from this session appear here for instant review.
              </p>
            ) : (
              <div className="sidebar-history-list">
                {history.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="sidebar-history-item"
                    onClick={() => loadHistoryRecord(item)}
                  >
                    <div className="history-route mono">{item.routeLabel}</div>
                    <div className="history-meta">
                      New PNR <span className="mono">{item.newPnr}</span> · {item.timestamp}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="sidebar-section sidebar-tips">
            <div className="sidebar-section-title">What you can type</div>
            <ul className="sidebar-tips-list">
              <li>
                Hinglish: <em>“Meri Delhi se Bangalore wali flight cancel ho gayi”</em>
              </li>
              <li>
                PNR lookup: <span className="mono">DEL882</span>,{" "}
                <span className="mono">BOM314</span>, <span className="mono">HYD501</span>
              </li>
              <li>
                Flight code: <span className="mono">AI-505</span>,{" "}
                <span className="mono">6E-419</span>, <span className="mono">UK-877</span>
              </li>
            </ul>
          </div>
        </aside>

        {mobileSidebarOpen && (
          <div
            className="sidebar-backdrop"
            onClick={() => setMobileSidebarOpen(false)}
            aria-hidden="true"
          />
        )}

        {/* Center Conversational Chatbot Stage */}
        <section className="chat-workspace" aria-label="TripRescue AI Chatbot">
          <div className="chat-scroll-region">
            <div className="chat-thread">
              {!hasUserMessages && (
                <div className="chat-onboarding-card">
                  <div className="onboarding-head">
                    <span className="onboarding-badge">
                      <Sparkles size={14} />
                      Autonomous 4-Tool Concierge
                    </span>
                    <span className="mono onboarding-endpoint">
                      {mode === "graft-ws" ? "ws://localhost/ws" : "POST http://localhost:80/mcp"}
                    </span>
                  </div>
                  <h1 className="onboarding-title">
                    Describe a disrupted flight to rescue the entire trip
                  </h1>
                  <p className="onboarding-copy">
                    One message checks flight status, secures an alternate seat, updates linked hotel check-in (+45 min buffer with fee waiver), and submits the DGCA compensation claim.
                  </p>
                  <div className="onboarding-starters">
                    {ROUTE_PREVIEWS.map((route) => (
                      <button
                        key={route.id}
                        type="button"
                        className="starter-card-btn"
                        disabled={busy}
                        onClick={() => void executePrompt(route.prompt)}
                      >
                        <div className="starter-card-top">
                          <span className="mono starter-route">
                            {route.originCode} → {route.destCode} ({route.flightNumber})
                          </span>
                          <span className="starter-status">{route.statusLabel}</span>
                        </div>
                        <div className="starter-prompt">“{route.prompt}”</div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <AnimatePresence initial={false}>
                {messages.map((msg) => (
                  <motion.div
                    key={msg.id}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                    className={`message-row ${msg.role}`}
                  >
                    <div className={`message-bubble ${msg.role} ${msg.isError ? "error" : ""}`}>
                      <div className="message-meta-row">
                        <span className="message-sender">
                          {msg.role === "user" ? "Traveller" : "TripRescue AI"}
                        </span>
                        <span className="message-time mono">{msg.timestamp}</span>
                      </div>

                      <p className="message-text">{msg.text}</p>

                      {msg.isError && msg.retryQuery && (
                        <div className="error-actions-row">
                          <button
                            type="button"
                            className="retry-btn"
                            disabled={busy}
                            onClick={() => void executePrompt(msg.retryQuery!)}
                          >
                            <RotateCcw size={13} />
                            <span>Retry request</span>
                          </button>
                          <button
                            type="button"
                            className="recheck-btn"
                            onClick={() => void refreshGatewayHealth()}
                          >
                            Check Gateway :80
                          </button>
                        </div>
                      )}

                      {msg.recovery && (
                        <div className="recovery-bundle">
                          <div className="bundle-header">
                            <div className="bundle-title-group">
                              <span className="bundle-title">
                                Synchronized Trip Recovery Receipt
                              </span>
                              <span className="bundle-sub">
                                Passenger: {msg.recovery.flightStatus.passenger_name} ·{" "}
                                {msg.recovery.transportMode === "graft-ws"
                                  ? "Executed via Graft WS"
                                  : "Executed via MCP HTTP"}
                              </span>
                            </div>

                            <button
                              type="button"
                              className="copy-itinerary-btn"
                              onClick={() =>
                                void copyText(
                                  `summary-${msg.id}`,
                                  formatBundleClipboardText(msg.recovery!)
                                )
                              }
                            >
                              {copiedId === `summary-${msg.id}` ? (
                                <>
                                  <Check size={13} />
                                  <span>Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy size={13} />
                                  <span>Copy itinerary</span>
                                </>
                              )}
                            </button>
                          </div>

                          <div className="bundle-grid">
                            {/* Disrupted Flight */}
                            <div className="bundle-cell">
                              <div className="cell-label">
                                <Plane size={13} />
                                <span>Disrupted Flight</span>
                              </div>
                              <div className="cell-main">
                                {msg.recovery.flightStatus.airline}{" "}
                                <span className="mono">
                                  {msg.recovery.flightStatus.flight_number}
                                </span>
                              </div>
                              <div className="cell-sub">
                                <span className="signal-alert">
                                  {msg.recovery.flightStatus.status}
                                </span>{" "}
                                · {msg.recovery.flightStatus.origin_code} →{" "}
                                {msg.recovery.flightStatus.destination_code} · PNR{" "}
                                <span className="mono">{msg.recovery.flightStatus.pnr}</span>
                              </div>
                              <div className="cell-note">
                                {msg.recovery.flightStatus.reason}
                              </div>
                            </div>

                            {/* Alternate Flight */}
                            {msg.recovery.alternateFlight && (
                              <div className="bundle-cell">
                                <div className="cell-label">
                                  <CheckCircle2 size={13} />
                                  <span>Confirmed Rebooking</span>
                                </div>
                                <div className="cell-main">
                                  {msg.recovery.alternateFlight.booked_airline}{" "}
                                  <span className="mono">
                                    {msg.recovery.alternateFlight.booked_flight_number}
                                  </span>
                                </div>
                                <div className="cell-sub">
                                  <button
                                    type="button"
                                    className="inline-copy-pill mono"
                                    onClick={() =>
                                      void copyText(
                                        `pnr-${msg.id}`,
                                        msg.recovery!.alternateFlight!.new_pnr
                                      )
                                    }
                                    title="Copy new PNR"
                                  >
                                    {msg.recovery.alternateFlight.new_pnr}
                                    {copiedId === `pnr-${msg.id}` ? (
                                      <Check size={11} />
                                    ) : (
                                      <Copy size={11} />
                                    )}
                                  </button>{" "}
                                  · Dep{" "}
                                  <span className="mono">
                                    {formatTimeShort(
                                      msg.recovery.alternateFlight.departure_time
                                    )}
                                  </span>
                                </div>
                                <div className="cell-note">
                                  {msg.recovery.alternateFlight.seat_number} · Fare diff INR{" "}
                                  {msg.recovery.alternateFlight.fare_difference_inr}
                                </div>
                              </div>
                            )}

                            {/* Hotel Check-in */}
                            {msg.recovery.hotelCheckin && (
                              <div className="bundle-cell">
                                <div className="cell-label">
                                  <Building2 size={13} />
                                  <span>Hotel Check-in Shifted</span>
                                </div>
                                <div className="cell-main">
                                  {msg.recovery.hotelCheckin.hotel_name}
                                </div>
                                <div className="cell-sub">
                                  <button
                                    type="button"
                                    className="inline-copy-pill mono"
                                    onClick={() =>
                                      void copyText(
                                        `htl-${msg.id}`,
                                        msg.recovery!.hotelCheckin!.confirmation_code
                                      )
                                    }
                                    title="Copy hotel confirmation code"
                                  >
                                    {msg.recovery.hotelCheckin.confirmation_code}
                                    {copiedId === `htl-${msg.id}` ? (
                                      <Check size={11} />
                                    ) : (
                                      <Copy size={11} />
                                    )}
                                  </button>{" "}
                                  ·{" "}
                                  <span className="mono">
                                    {formatTimeShort(
                                      msg.recovery.hotelCheckin.previous_checkin
                                    )}{" "}
                                    →{" "}
                                    {formatTimeShort(
                                      msg.recovery.hotelCheckin.updated_checkin
                                    )}
                                  </span>
                                </div>
                                <div className="cell-note signal-ok-note">
                                  Late check-in fee waived ·{" "}
                                  {msg.recovery.hotelCheckin.hotel_booking_id}
                                </div>
                              </div>
                            )}

                            {/* DGCA Claim */}
                            {msg.recovery.delayClaim && (
                              <div className="bundle-cell">
                                <div className="cell-label">
                                  <ReceiptIndianRupee size={13} />
                                  <span>DGCA Claim Filed</span>
                                </div>
                                <div className="cell-main mono">
                                  INR {msg.recovery.delayClaim.eligible_amount_inr}
                                </div>
                                <div className="cell-sub">
                                  <button
                                    type="button"
                                    className="inline-copy-pill mono"
                                    onClick={() =>
                                      void copyText(
                                        `clm-${msg.id}`,
                                        msg.recovery!.delayClaim!.claim_id
                                      )
                                    }
                                    title="Copy DGCA claim ID"
                                  >
                                    {msg.recovery.delayClaim.claim_id}
                                    {copiedId === `clm-${msg.id}` ? (
                                      <Check size={11} />
                                    ) : (
                                      <Copy size={11} />
                                    )}
                                  </button>{" "}
                                  · {msg.recovery.delayClaim.estimated_settlement}
                                </div>
                                <div className="cell-note">
                                  {msg.recovery.delayClaim.payout_method}
                                </div>
                              </div>
                            )}
                          </div>

                          {/* Expandable Alternate Flight Options */}
                          {msg.recovery.alternateFlight &&
                            msg.recovery.alternateFlight.options.length > 1 && (
                              <div className="bundle-options-drawer">
                                <button
                                  type="button"
                                  className="options-toggle-btn"
                                  onClick={() =>
                                    setExpandedOptions((prev) => ({
                                      ...prev,
                                      [msg.id]: !prev[msg.id],
                                    }))
                                  }
                                >
                                  <span>
                                    {expandedOptions[msg.id]
                                      ? "Hide alternate flights evaluated"
                                      : `Compare all ${msg.recovery.alternateFlight.options.length} alternate flights evaluated`}
                                  </span>
                                  <ChevronDown
                                    size={14}
                                    className={expandedOptions[msg.id] ? "rotated" : ""}
                                  />
                                </button>

                                {expandedOptions[msg.id] && (
                                  <div className="options-table-wrap">
                                    <table className="options-table">
                                      <thead>
                                        <tr>
                                          <th>Flight</th>
                                          <th>Window</th>
                                          <th>Duration</th>
                                          <th>Cabin / Seats</th>
                                          <th>Fare Diff</th>
                                        </tr>
                                      </thead>
                                      <tbody>
                                        {msg.recovery.alternateFlight.options.map((opt) => (
                                          <tr
                                            key={opt.flight_number}
                                            className={
                                              opt.flight_number ===
                                              msg.recovery?.alternateFlight?.booked_flight_number
                                                ? "selected-option"
                                                : ""
                                            }
                                          >
                                            <td className="mono">
                                              {opt.airline} {opt.flight_number}
                                            </td>
                                            <td className="mono">
                                              {formatTimeShort(opt.departure_time)} –{" "}
                                              {formatTimeShort(opt.arrival_time)}
                                            </td>
                                            <td>{opt.duration_minutes}m</td>
                                            <td>
                                              {opt.cabin_class} ({opt.seats_left} left)
                                            </td>
                                            <td className="mono">
                                              {opt.fare_difference_inr === 0
                                                ? "INR 0 (Selected)"
                                                : `+INR ${opt.fare_difference_inr}`}
                                            </td>
                                          </tr>
                                        ))}
                                      </tbody>
                                    </table>
                                  </div>
                                )}
                              </div>
                            )}
                        </div>
                      )}
                    </div>
                  </motion.div>
                ))}
              </AnimatePresence>

              {busy && (
                <div className="message-row assistant">
                  <div className="message-bubble assistant running-bubble">
                    <div className="running-indicator">
                      <span className="pulse-ring" />
                      <span>
                        Executing{" "}
                        <code className="mono">
                          {activeStep ? `${activeStep.methodName}()` : "recovery chain"}
                        </code>
                        ...
                      </span>
                    </div>
                  </div>
                </div>
              )}

              <div ref={chatEndRef} />
            </div>
          </div>

          {/* Sticky Bottom Prompt Composer */}
          <div className="composer-dock">
            <div className="composer-suggestions">
              {ROUTE_PREVIEWS.map((route) => (
                <button
                  key={route.id}
                  type="button"
                  className="composer-chip"
                  disabled={busy}
                  onClick={() => void executePrompt(route.prompt)}
                >
                  <span className="mono">
                    {route.originCode} → {route.destCode}
                  </span>
                  <span>{route.flightNumber}</span>
                </button>
              ))}
            </div>

            <form className="composer-form" onSubmit={handleComposerSubmit}>
              <input
                ref={inputRef}
                type="text"
                className="composer-input"
                value={composerInput}
                onChange={(e) => setComposerInput(e.target.value)}
                placeholder="Describe your disrupted flight in Hinglish or English (e.g. DEL882, AI-505, Mumbai se Goa delay)..."
                disabled={busy}
                aria-label="Message TripRescue AI"
              />
              <button
                type="submit"
                className="composer-send-btn"
                disabled={busy || !composerInput.trim()}
              >
                <Send size={14} />
                <span>{busy ? "Rescuing..." : "Send"}</span>
              </button>
            </form>
          </div>
        </section>

        {/* Right Live Execution Inspector Drawer */}
        {showTrace && (
          <aside className="trace-drawer" aria-label="Live method chain telemetry">
            <div className="trace-drawer-head">
              <div className="trace-title-row">
                <Activity size={15} />
                <h2>Live Method Chain</h2>
              </div>
              <span className="trace-endpoint mono">
                {mode === "graft-ws" ? "ws://localhost/ws" : "POST :80/mcp"}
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
        )}
      </div>
    </div>
  );
}
