import { FormEvent, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  ArrowLeft,
  Bot,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  ExternalLink,
  History,
  KeyRound,
  Menu,
  Mic,
  PanelRightClose,
  PanelRightOpen,
  Plane,
  Plus,
  ReceiptIndianRupee,
  RefreshCw,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  X,
} from "lucide-react";
import { useVoiceRescue } from "../hooks/useVoiceRescue";
import {
  checkGatewayHealth,
  GRAFT_GATEWAY_LABEL,
  GRAFT_MCP_URL,
  GRAFT_VISION_URL,
  GRAFT_WS_URL,
  RecoveryBundle,
  TraceStep,
  TransportMode,
} from "../graft/client";
import {
  OrchestratorKind,
  runDynamicTripRescue,
} from "../graft/agent";
import { ROUTE_PREVIEWS } from "../data/routes";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  timestamp: string;
  recovery?: RecoveryBundle;
  orchestrator?: OrchestratorKind;
  toolsUsedCount?: number;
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

const ANTHROPIC_KEY_STORAGE = "triprescue_anthropic_api_key";

const INITIAL_TRACE: TraceStep[] = [
  {
    id: "step-1",
    methodName: "check_flight_status",
    argsPreview: "Available MCP tool · invoked on demand",
    status: "pending",
  },
  {
    id: "step-2",
    methodName: "find_alternate_flights",
    argsPreview: "Available MCP tool · invoked for alternates or rebooking",
    status: "pending",
  },
  {
    id: "step-3",
    methodName: "update_hotel_checkin",
    argsPreview: "Available MCP tool · invoked for hotel late check-in",
    status: "pending",
  },
  {
    id: "step-4",
    methodName: "file_delay_claim",
    argsPreview: "Available MCP tool · invoked for DGCA claims",
    status: "pending",
  },
];

const DYNAMIC_PROMPT_EXAMPLES = [
  {
    label: "Status check only (1 tool)",
    prompt: "Check status of flight AI-505",
  },
  {
    label: "Compare options only (2 tools)",
    prompt: "Compare alternate flight options from DEL to BLR without booking",
  },
];

const WELCOME_MESSAGE: ChatMessage = {
  id: "welcome",
  role: "assistant",
  timestamp: "Ready",
  text: "Namaste! Apni delayed ya cancelled flight batao (Hinglish, English, PNR jaise DEL882, ya sirf status puchho). Main prompt ke hisaab se dynamically Graftcode MCP tools choose karke flight, hotel late check-in, aur DGCA claim resolve karunga.",
};

function formatTimeShort(iso: string): string {
  const match = iso.match(/T(\d{2}:\d{2})/);
  return match ? match[1] : iso;
}

function nowLabel(): string {
  return new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function formatBundleClipboardText(bundle: RecoveryBundle): string {
  const lines = ["TripRescue AI — Recovery Summary"];
  if (bundle.flightStatus) {
    lines.push(
      `Flight: ${bundle.flightStatus.airline} ${bundle.flightStatus.flight_number} (${bundle.flightStatus.origin_code} -> ${bundle.flightStatus.destination_code}, PNR ${bundle.flightStatus.pnr}) [${bundle.flightStatus.status}]`
    );
  }
  if (bundle.alternateFlight?.booked_flight_number) {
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
  const [discoveredTools, setDiscoveredTools] = useState<string[]>([
    "check_flight_status",
    "find_alternate_flights",
    "update_hotel_checkin",
    "file_delay_claim",
  ]);
  const [expandedJson, setExpandedJson] = useState<Record<string, boolean>>({});
  const [expandedOptions, setExpandedOptions] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showTrace, setShowTrace] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.innerWidth >= 1120 : true
  );
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [showKeyModal, setShowKeyModal] = useState(false);
  const [anthropicKey, setAnthropicKey] = useState<string>(() => {
    try {
      return sessionStorage.getItem(ANTHROPIC_KEY_STORAGE) ?? "";
    } catch {
      return "";
    }
  });
  const [keyDraft, setKeyDraft] = useState<string>(anthropicKey);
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
  const executePromptRef = useRef<(text: string) => void>(() => {});

  const {
    supported: voiceSupported,
    listening: voiceListening,
    voiceLang,
    setVoiceLang,
    voiceError,
    clearVoiceError,
    startListening,
    stopListening,
  } = useVoiceRescue({
    onInterimTranscript: (text) => setComposerInput(text),
    onFinalTranscript: (text) => {
      setComposerInput(text);
      executePromptRef.current(text);
    },
  });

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
        setShowKeyModal(false);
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

  function saveAnthropicKey(e: FormEvent) {
    e.preventDefault();
    const cleaned = keyDraft.trim();
    setAnthropicKey(cleaned);
    try {
      if (cleaned) {
        sessionStorage.setItem(ANTHROPIC_KEY_STORAGE, cleaned);
      } else {
        sessionStorage.removeItem(ANTHROPIC_KEY_STORAGE);
      }
    } catch {
      // Ignore sessionStorage failures.
    }
    setShowKeyModal(false);
  }

  function clearAnthropicKey() {
    setKeyDraft("");
    setAnthropicKey("");
    try {
      sessionStorage.removeItem(ANTHROPIC_KEY_STORAGE);
    } catch {
      // Ignore sessionStorage failures.
    }
    setShowKeyModal(false);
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

  async function executePrompt(
    rawText: string,
    options?: { forceFallback?: boolean; overrideMode?: TransportMode }
  ) {
    const trimmed = rawText.trim();
    if (!trimmed || busy) return;

    const activeMode = options?.overrideMode ?? mode;
    if (options?.overrideMode && options.overrideMode !== mode) {
      setMode(options.overrideMode);
    }

    if (voiceListening) {
      stopListening();
    }
    clearVoiceError();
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
      const result = await runDynamicTripRescue(
        trimmed,
        activeMode,
        options?.forceFallback ? null : anthropicKey,
        setTrace
      );
      onGatewayStatusChange(true);
      setDiscoveredTools(result.discoveredTools);

      const assistantMsg: ChatMessage = {
        id: `a-${Date.now()}`,
        role: "assistant",
        text: result.assistantText,
        timestamp: nowLabel(),
        recovery: result.bundle,
        orchestrator: result.orchestrator,
        toolsUsedCount: result.steps.length,
      };
      setMessages((prev) => [...prev, assistantMsg]);

      if (result.bundle?.flightStatus?.found) {
        const fs = result.bundle.flightStatus;
        setHistory((prev) => [
          {
            id: `hist-${Date.now()}`,
            query: trimmed,
            routeLabel: `${fs.origin_code} → ${fs.destination_code} · ${fs.flight_number}`,
            newPnr: result.bundle?.alternateFlight?.new_pnr || fs.pnr,
            claimId: result.bundle?.delayClaim?.claim_id ?? "",
            timestamp: nowLabel(),
            bundle: result.bundle!,
          },
          ...prev.slice(0, 9),
        ]);
      }
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      const isAnthropicAuthOrApi =
        detail.includes("Anthropic") || detail.includes("Claude");
      if (!isAnthropicAuthOrApi) {
        onGatewayStatusChange(false);
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: "assistant",
          timestamp: nowLabel(),
          text: isAnthropicAuthOrApi
            ? detail
            : `Backend se connect nahi ho paya (${detail}). Verify karo ki TripRescue backend gateway online hai.`,
          isError: true,
          retryQuery: trimmed,
        },
      ]);
    } finally {
      setBusy(false);
      window.setTimeout(() => inputRef.current?.focus(), 60);
    }
  }

  executePromptRef.current = (text: string) => {
    void executePrompt(text);
  };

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
        text: formatBundleClipboardText(item.bundle).replace(/\n/g, " · "),
        timestamp: item.timestamp,
        recovery: item.bundle,
      },
    ]);
  }

  const completedCount = trace.filter((s) => s.status === "done").length;
  const activeStep = trace.find((s) => s.status === "running");
  const runningIndex = trace.findIndex((s) => s.status === "running");
  const railRatio =
    trace.length === 0
      ? 0
      : runningIndex >= 0
        ? (runningIndex + 0.5) / trace.length
        : completedCount / trace.length;

  const hasUserMessages = messages.some((m) => m.role === "user");
  const hasClaudeKey = Boolean(anthropicKey.trim());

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
            <span className="app-brand-env mono">
              {GRAFT_GATEWAY_LABEL === "Gateway :80" ? ":80" : "Live"}
            </span>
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

          <div className="key-popover-anchor">
            <button
              type="button"
              className={`agent-mode-btn ${hasClaudeKey ? "claude-active" : ""}`}
              onClick={() => {
                setKeyDraft(anthropicKey);
                setShowKeyModal((v) => !v);
              }}
              title="Configure optional Anthropic API key for Claude Opus 5.5"
            >
              <Bot size={14} />
              <span>
                {hasClaudeKey ? "Claude Opus 5.5" : "MCP Planner (Auto)"}
              </span>
              <KeyRound size={12} />
            </button>

            {showKeyModal && (
              <div className="key-popover" role="dialog" aria-label="Anthropic API key configuration">
                <div className="key-popover-head">
                  <span>Claude Opus 5.5 MCP Agent</span>
                  <button
                    type="button"
                    className="icon-close-btn"
                    onClick={() => setShowKeyModal(false)}
                    aria-label="Close key settings"
                  >
                    <X size={14} />
                  </button>
                </div>
                <p className="key-popover-copy">
                  Paste an Anthropic API key to let <strong>Claude Opus 5.5</strong> dynamically select MCP tools. Stored only in this tab’s <code>sessionStorage</code>. Without a key, the built-in zero-key Dynamic MCP Planner runs automatically.
                </p>
                <form onSubmit={saveAnthropicKey} className="key-popover-form">
                  <input
                    type="password"
                    className="key-popover-input"
                    value={keyDraft}
                    onChange={(e) => setKeyDraft(e.target.value)}
                    placeholder="sk-ant-..."
                    autoComplete="off"
                  />
                  <div className="key-popover-actions">
                    <button type="submit" className="key-save-btn">
                      Save key
                    </button>
                    {hasClaudeKey && (
                      <button
                        type="button"
                        className="key-clear-btn"
                        onClick={clearAnthropicKey}
                      >
                        Clear (Use fallback)
                      </button>
                    )}
                  </div>
                </form>
              </div>
            )}
          </div>

          <div className="transport-switch" role="group" aria-label="Backend transport">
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
                  ? "Checking..."
                  : gatewayUp
                    ? `${GRAFT_GATEWAY_LABEL} Online`
                    : `${GRAFT_GATEWAY_LABEL} Offline`}
            </span>
            <RefreshCw size={12} className={checkingHealth ? "spin" : ""} />
          </button>

          <a
            className="topbar-vision-link"
            href={GRAFT_VISION_URL}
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
            <div className="sidebar-section-title">Full trip rescues</div>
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
            <div className="sidebar-section-title">Dynamic tool selection</div>
            <div className="sidebar-scenarios">
              {DYNAMIC_PROMPT_EXAMPLES.map((ex) => (
                <button
                  key={ex.label}
                  type="button"
                  className="sidebar-scenario-btn"
                  disabled={busy}
                  onClick={() => void executePrompt(ex.prompt)}
                >
                  <div className="sidebar-scenario-top">{ex.label}</div>
                  <div className="sidebar-scenario-sub">“{ex.prompt}”</div>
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
                Completed recoveries from this session appear here for instant review.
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
                      PNR <span className="mono">{item.newPnr}</span> · {item.timestamp}
                    </div>
                  </button>
                ))}
              </div>
            )}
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
                      {hasClaudeKey
                        ? "Claude Opus 5.5 · Live MCP Tool Agent"
                        : "Dynamic MCP Agent (Zero-Key Auto Fallback)"}
                    </span>
                    <span className="mono onboarding-endpoint">
                      {mode === "mcp-http" ? `POST ${GRAFT_MCP_URL}` : GRAFT_WS_URL}
                    </span>
                  </div>
                  <h1 className="onboarding-title">
                    Ask for flight status, compare alternates, or rescue the entire trip
                  </h1>
                  <p className="onboarding-copy">
                    {hasClaudeKey
                      ? "Claude Opus 5.5 inspects live tools discovered from Graftcode /mcp and invokes only what your question requires."
                      : "Discovers tools from Graftcode /mcp and dynamically chooses 1, 2, or all 4 tools based on your query — or add an Anthropic key in the top bar for Claude Opus 5.5."}
                  </p>
                  {voiceSupported && (
                    <div className="onboarding-voice-row">
                      <button
                        type="button"
                        className={`voice-panic-cta ${voiceListening ? "active" : ""}`}
                        disabled={busy}
                        onClick={startListening}
                      >
                        {voiceListening ? <Square size={14} /> : <Mic size={14} />}
                        <span>
                          {voiceListening
                            ? "Listening — speak your disrupted flight..."
                            : "Speak in Hinglish or English (Airport Voice Rescue)"}
                        </span>
                      </button>
                    </div>
                  )}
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
                        <div className="message-sender-group">
                          <span className="message-sender">
                            {msg.role === "user" ? "Traveller" : "TripRescue AI"}
                          </span>
                          {msg.orchestrator && (
                            <span className="orchestrator-pill mono">
                              {msg.orchestrator === "claude-opus-5-5"
                                ? "Claude Opus 5.5"
                                : "Dynamic MCP"}
                              {typeof msg.toolsUsedCount === "number"
                                ? ` · ${msg.toolsUsedCount} tool${msg.toolsUsedCount === 1 ? "" : "s"}`
                                : ""}
                            </span>
                          )}
                        </div>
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
                          {mode === "mcp-http" && (
                            <button
                              type="button"
                              className="recheck-btn"
                              disabled={busy}
                              onClick={() =>
                                void executePrompt(msg.retryQuery!, {
                                  overrideMode: "graft-ws",
                                })
                              }
                            >
                              Switch to Graft WS
                            </button>
                          )}
                          {hasClaudeKey && (
                            <button
                              type="button"
                              className="recheck-btn"
                              disabled={busy}
                              onClick={() =>
                                void executePrompt(msg.retryQuery!, {
                                  forceFallback: true,
                                })
                              }
                            >
                              Run via zero-key MCP fallback
                            </button>
                          )}
                          <button
                            type="button"
                            className="recheck-btn"
                            onClick={() => void refreshGatewayHealth()}
                          >
                            Check {GRAFT_GATEWAY_LABEL}
                          </button>
                        </div>
                      )}

                      {msg.recovery && msg.recovery.flightStatus?.found && (
                        <div className="recovery-bundle">
                          <div className="bundle-header">
                            <div className="bundle-title-group">
                              <span className="bundle-title">
                                Synchronized Trip Recovery Receipt
                              </span>
                              <span className="bundle-sub">
                                Passenger: {msg.recovery.flightStatus.passenger_name} ·{" "}
                                {msg.recovery.transportMode === "mcp-http"
                                  ? "Executed via MCP HTTP"
                                  : "Executed via Graft WS"}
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
                                  <span>Copy summary</span>
                                </>
                              )}
                            </button>
                          </div>

                          <div className="bundle-grid">
                            {/* Flight Status */}
                            <div className="bundle-cell">
                              <div className="cell-label">
                                <Plane size={13} />
                                <span>Flight Status</span>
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

                            {/* Alternate Flight (Booked or Options-only) */}
                            {msg.recovery.alternateFlight && (
                              <div className="bundle-cell">
                                <div className="cell-label">
                                  <CheckCircle2 size={13} />
                                  <span>
                                    {msg.recovery.alternateFlight.booked_flight_number
                                      ? "Confirmed Rebooking"
                                      : "Alternate Options Found"}
                                  </span>
                                </div>
                                {msg.recovery.alternateFlight.booked_flight_number ? (
                                  <>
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
                                  </>
                                ) : (
                                  <>
                                    <div className="cell-main">
                                      {msg.recovery.alternateFlight.options.length} available options
                                    </div>
                                    <div className="cell-sub">
                                      Earliest:{" "}
                                      <span className="mono">
                                        {msg.recovery.alternateFlight.options[0]?.flight_number}
                                      </span>{" "}
                                      at{" "}
                                      <span className="mono">
                                        {formatTimeShort(
                                          msg.recovery.alternateFlight.departure_time
                                        )}
                                      </span>
                                    </div>
                                    <div className="cell-note">
                                      Not booked yet (expand comparison table below)
                                    </div>
                                  </>
                                )}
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
                            msg.recovery.alternateFlight.options.length > 0 && (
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
                                                ? opt.flight_number ===
                                                  msg.recovery?.alternateFlight
                                                    ?.booked_flight_number
                                                  ? "INR 0 (Booked)"
                                                  : "INR 0 (Waiver)"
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
                        {activeStep
                          ? `Calling ${activeStep.methodName}()...`
                          : hasClaudeKey
                            ? "Claude Opus 5.5 is selecting MCP tools..."
                            : "Discovering MCP tools and planning..."}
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
              <button
                type="button"
                className="composer-chip"
                disabled={busy}
                onClick={() => void executePrompt("Check status of flight AI-505")}
              >
                Status only
              </button>
            </div>

            {voiceListening && (
              <div className="voice-live-banner" role="status" aria-live="polite">
                <span className="voice-pulse-dot" aria-hidden="true" />
                <span>
                  Listening in{" "}
                  <strong className="mono">
                    {voiceLang === "en-IN" ? "Hinglish (EN-IN)" : "Hindi (HI-IN)"}
                  </strong>{" "}
                  — say e.g. “Meri Delhi se Bangalore wali flight cancel ho gayi”
                </span>
                <button
                  type="button"
                  className="voice-stop-link"
                  onClick={stopListening}
                >
                  Stop
                </button>
              </div>
            )}

            {voiceError && (
              <div className="voice-error-banner" role="alert">
                <span>{voiceError}</span>
                <button
                  type="button"
                  className="icon-close-btn"
                  onClick={clearVoiceError}
                  aria-label="Dismiss voice notice"
                >
                  <X size={13} />
                </button>
              </div>
            )}

            <form className={`composer-form ${voiceListening ? "listening" : ""}`} onSubmit={handleComposerSubmit}>
              <input
                ref={inputRef}
                type="text"
                className="composer-input"
                value={composerInput}
                onChange={(e) => setComposerInput(e.target.value)}
                placeholder={
                  voiceListening
                    ? "Listening... speak clearly into your microphone"
                    : "Ask flight status, compare alternates, or tap the mic to speak in Hinglish..."
                }
                disabled={busy}
                aria-label="Message TripRescue AI"
              />
              {voiceSupported && (
                <div className="composer-voice-group">
                  <button
                    type="button"
                    className="voice-lang-btn mono"
                    disabled={busy || voiceListening}
                    onClick={() =>
                      setVoiceLang((prev) => (prev === "en-IN" ? "hi-IN" : "en-IN"))
                    }
                    title="Switch speech recognition accent/language (EN-IN for Hinglish, HI-IN for Hindi)"
                  >
                    {voiceLang === "en-IN" ? "EN-IN" : "HI-IN"}
                  </button>
                  <button
                    type="button"
                    className={`voice-mic-btn ${voiceListening ? "listening" : ""}`}
                    disabled={busy}
                    onClick={startListening}
                    aria-label={
                      voiceListening ? "Stop voice input" : "Speak disrupted flight in Hinglish or English"
                    }
                    title={
                      voiceListening
                        ? "Stop listening"
                        : "Speak in Hinglish or English (hands-free Airport Rescue)"
                    }
                  >
                    {voiceListening ? <Square size={14} /> : <Mic size={16} />}
                    <span className="voice-mic-label">
                      {voiceListening ? "Listening" : "Voice"}
                    </span>
                  </button>
                </div>
              )}
              {!voiceSupported && (
                <button
                  type="button"
                  className="voice-mic-btn unsupported"
                  disabled
                  title="Voice input requires Chrome or Edge"
                  aria-label="Voice input unsupported in this browser"
                >
                  <Mic size={16} />
                </button>
              )}
              <button
                type="submit"
                className="composer-send-btn"
                disabled={busy || !composerInput.trim()}
              >
                <Send size={14} />
                <span>{busy ? "Running..." : "Send"}</span>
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
                {mode === "mcp-http" ? "/mcp (HTTP)" : "/ws (Graft)"}
              </span>
            </div>

            <div className="mcp-tools-banner">
              <span className="mcp-tools-label">
                {mode === "mcp-http" ? "MCP tools/list" : "Graft WS methods"}
              </span>
              <span className="mono mcp-tools-count">
                {discoveredTools.length} tools available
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
