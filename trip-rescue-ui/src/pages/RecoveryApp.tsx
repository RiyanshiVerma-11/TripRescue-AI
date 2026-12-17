import { FormEvent, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  ArrowLeft,
  Bot,
  Building2,
  CalendarClock,
  Car,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  FileDown,
  History,
  KeyRound,
  Layers,
  Loader2,
  Mail,
  Menu,
  MessageCircle,
  Mic,
  PanelRightClose,
  PanelRightOpen,
  Plane,
  Plus,
  ReceiptIndianRupee,
  RefreshCw,
  RotateCcw,
  Scale,
  Send,
  Settings,
  ShieldAlert,
  Sparkles,
  Square,
  X,
} from "lucide-react";
import { useVoiceRescue } from "../hooks/useVoiceRescue";
import {
  AiCapabilitiesPayload,
  checkGatewayHealth,
  computeCheckinWindow,
  fetchServerAiCapabilities,
  GRAFT_GATEWAY_LABEL,
  GRAFT_MCP_URL,
  GRAFT_VISION_URL,
  GRAFT_WS_URL,
  RecoveryBundle,
  TraceStep,
  TransportMode,
} from "../graft/client";
import {
  confirmUserSelectedFlight,
  detectLlmProvider,
  LlmProviderPref,
  OrchestratorKind,
  runDynamicTripRescue,
} from "../graft/agent";
import { ROUTE_PREVIEWS } from "../data/routes";
import {
  buildHotelMailtoUrl,
  buildWhatsAppShareUrl,
  formatRecoverySummaryText,
  recoveryBundleToPassData,
  saveRescuePassPdf,
} from "../utils/recoveryActions";
import { ArchitectureModal } from "../components/ArchitectureModal";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  timestamp: string;
  recovery?: RecoveryBundle;
  historyId?: string;
  sourceQuery?: string;
  orchestrator?: OrchestratorKind;
  orchestratorModel?: string;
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

const LLM_KEY_STORAGE = "triprescue_llm_api_key";
const LLM_PROVIDER_STORAGE = "triprescue_llm_provider";
const LEGACY_ANTHROPIC_KEY_STORAGE = "triprescue_anthropic_api_key";

const INITIAL_TRACE: TraceStep[] = [
  {
    id: "step-1",
    methodName: "check_flight_status",
    argsPreview: "Inspects live PNR, route, or disruption status",
    status: "pending",
  },
  {
    id: "step-2",
    methodName: "find_alternate_flights",
    argsPreview: "Finds protected zero-waiver seats & alternates",
    status: "pending",
  },
  {
    id: "step-3",
    methodName: "update_hotel_checkin",
    argsPreview: "Shifts hotel ETA (+45m buffer) & waives fee",
    status: "pending",
  },
  {
    id: "step-4",
    methodName: "reschedule_airport_cab",
    argsPreview: "Shifts airport pickup cab to land_time + 20m",
    status: "pending",
  },
  {
    id: "step-5",
    methodName: "check_downstream_conflicts",
    argsPreview: "Checks dinner cutoff, rest & meeting times",
    status: "pending",
  },
  {
    id: "step-6",
    methodName: "file_delay_claim",
    argsPreview: "Evaluates DGCA CAR rules & files claim",
    status: "pending",
  },
];

const DYNAMIC_PROMPT_EXAMPLES = [
  {
    label: "Status check only",
    toolCount: "1 tool",
    prompt: "Check status of flight AI-505",
  },
  {
    label: "Compare options only",
    toolCount: "2 tools",
    prompt: "Compare alternate flight options from DEL to BLR without booking",
  },
];

function formatTimeShort(iso: string): string {
  const match = iso.match(/T(\d{2}:\d{2})/);
  return match ? match[1] : iso;
}

function nowLabel(): string {
  return new Date().toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function buildStepPayloadPreview(step: TraceStep, mode: TransportMode): unknown {
  if (step.result !== undefined) {
    return step.result;
  }
  if (step.error) {
    return { error: step.error };
  }
  return {
    tool: step.methodName,
    transport: mode === "mcp-http" ? "POST /mcp" : "Graft WS /ws",
    status: step.status,
    description: step.argsPreview,
  };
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
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [trace, setTrace] = useState<TraceStep[]>(INITIAL_TRACE);
  const [discoveredTools, setDiscoveredTools] = useState<string[]>([
    "check_flight_status",
    "find_alternate_flights",
    "confirm_alternate_flight",
    "update_hotel_checkin",
    "reschedule_airport_cab",
    "check_downstream_conflicts",
    "file_delay_claim",
    "get_ai_capabilities",
    "orchestrate_trip_rescue",
  ]);
  const [serverAi, setServerAi] = useState<AiCapabilitiesPayload | null>(null);
  const [expandedJson, setExpandedJson] = useState<Record<string, boolean>>({});
  const [expandedOptions, setExpandedOptions] = useState<Record<string, boolean>>({});
  const [expandedDgca, setExpandedDgca] = useState<Record<string, boolean>>({});
  const [selectedSeats, setSelectedSeats] = useState<
    Record<string, Record<string, string>>
  >({});
  const [bookingOptionKey, setBookingOptionKey] = useState<string | null>(null);
  const [bookingErrorByMsg, setBookingErrorByMsg] = useState<
    Record<string, string>
  >({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showTrace, setShowTrace] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.innerWidth >= 1120 : true
  );
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [showSettingsMenu, setShowSettingsMenu] = useState(false);
  const [showArchitecture, setShowArchitecture] = useState(false);
  const [llmKey, setLlmKey] = useState<string>(() => {
    try {
      return (
        sessionStorage.getItem(LLM_KEY_STORAGE) ??
        sessionStorage.getItem(LEGACY_ANTHROPIC_KEY_STORAGE) ??
        ""
      );
    } catch {
      return "";
    }
  });
  const [llmProviderPref, setLlmProviderPref] = useState<LlmProviderPref>(() => {
    try {
      const saved = sessionStorage.getItem(LLM_PROVIDER_STORAGE);
      if (saved === "gemini" || saved === "groq" || saved === "anthropic" || saved === "auto") {
        return saved;
      }
    } catch {
      // Ignore storage errors.
    }
    return "auto";
  });
  const [keyDraft, setKeyDraft] = useState<string>(llmKey);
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
  const settingsRef = useRef<HTMLDivElement | null>(null);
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
        setShowSettingsMenu(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!showSettingsMenu) return;
    const onOutsideClick = (e: MouseEvent) => {
      if (settingsRef.current && !settingsRef.current.contains(e.target as Node)) {
        setShowSettingsMenu(false);
      }
    };
    document.addEventListener("mousedown", onOutsideClick);
    return () => document.removeEventListener("mousedown", onOutsideClick);
  }, [showSettingsMenu]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, busy]);

  useEffect(() => {
    let active = true;
    void fetchServerAiCapabilities(mode)
      .then((cap) => {
        if (active) setServerAi(cap);
      })
      .catch(() => {
        if (active) setServerAi(null);
      });
    return () => {
      active = false;
    };
  }, [mode, gatewayUp]);

  async function refreshGatewayHealth() {
    setCheckingHealth(true);
    const up = await checkGatewayHealth();
    onGatewayStatusChange(up);
    if (up) {
      try {
        const cap = await fetchServerAiCapabilities(mode);
        setServerAi(cap);
      } catch {
        setServerAi(null);
      }
    }
    setCheckingHealth(false);
  }

  function saveLlmKey(e: FormEvent) {
    e.preventDefault();
    const cleaned = keyDraft.trim();
    setLlmKey(cleaned);
    try {
      if (cleaned) {
        sessionStorage.setItem(LLM_KEY_STORAGE, cleaned);
      } else {
        sessionStorage.removeItem(LLM_KEY_STORAGE);
        sessionStorage.removeItem(LEGACY_ANTHROPIC_KEY_STORAGE);
      }
      sessionStorage.setItem(LLM_PROVIDER_STORAGE, llmProviderPref);
    } catch {
      // Ignore sessionStorage failures.
    }
    setShowSettingsMenu(false);
  }

  function clearLlmKey() {
    setKeyDraft("");
    setLlmKey("");
    try {
      sessionStorage.removeItem(LLM_KEY_STORAGE);
      sessionStorage.removeItem(LEGACY_ANTHROPIC_KEY_STORAGE);
    } catch {
      // Ignore sessionStorage failures.
    }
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
        options?.forceFallback ? null : llmKey,
        setTrace,
        llmProviderPref
      );
      onGatewayStatusChange(true);
      setDiscoveredTools(result.discoveredTools);

      const assistantMsgId = `a-${Date.now()}`;
      const historyRecordId = result.bundle?.flightStatus?.found
        ? `hist-${Date.now()}`
        : undefined;

      const assistantMsg: ChatMessage = {
        id: assistantMsgId,
        role: "assistant",
        text: result.assistantText,
        timestamp: nowLabel(),
        recovery: result.bundle,
        historyId: historyRecordId,
        sourceQuery: trimmed,
        orchestrator: result.orchestrator,
        orchestratorModel: result.orchestratorModel,
        toolsUsedCount: result.steps.length,
      };
      setMessages((prev) => [...prev, assistantMsg]);

      if (result.bundle?.flightStatus?.found && historyRecordId) {
        const fs = result.bundle.flightStatus;
        setHistory((prev) => [
          {
            id: historyRecordId,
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
      const isLlmAuthOrApi =
        detail.includes("Gemini") ||
        detail.includes("Groq") ||
        detail.includes("Anthropic") ||
        detail.includes("Claude") ||
        detail.includes("API key");
      if (!isLlmAuthOrApi) {
        onGatewayStatusChange(false);
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: "assistant",
          timestamp: nowLabel(),
          text: isLlmAuthOrApi
            ? detail
            : `Could not reach the backend gateway (${detail}). Check that the TripRescue backend is online in Settings.`,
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
    if (busy || bookingOptionKey) return;
    setMessages([]);
    setTrace(INITIAL_TRACE.map((step) => ({ ...step })));
    setExpandedJson({});
    setExpandedOptions({});
    setExpandedDgca({});
    setSelectedSeats({});
    setBookingErrorByMsg({});
    inputRef.current?.focus();
  }

  function handleSelectSeatForOption(
    msgId: string,
    flightNumber: string,
    seat: string
  ) {
    setSelectedSeats((prev) => ({
      ...prev,
      [msgId]: {
        ...(prev[msgId] ?? {}),
        [flightNumber]: seat,
      },
    }));
  }

  async function handleBookAlternateOption(
    msgId: string,
    historyId: string | undefined,
    sourceQuery: string | undefined,
    bundle: RecoveryBundle,
    selectedFlightNumber: string,
    seatNumber: string
  ) {
    if (busy || bookingOptionKey || !bundle.flightStatus) return;

    const optionKey = `${msgId}:${selectedFlightNumber}`;
    setBookingOptionKey(optionKey);
    setBookingErrorByMsg((prev) => {
      const next = { ...prev };
      delete next[msgId];
      return next;
    });

    try {
      const res = await confirmUserSelectedFlight({
        flightStatus: bundle.flightStatus,
        selectedFlightNumber,
        seatNumber,
        originalQuery: sourceQuery,
        existingClaim: bundle.delayClaim,
        mode,
        onTraceUpdate: setTrace,
      });

      onGatewayStatusChange(true);

      const updatedBundle: RecoveryBundle = {
        ...bundle,
        alternateFlight: res.alternateFlight,
        hotelCheckin: res.hotelCheckin,
        cabReschedule: res.cabReschedule,
        downstreamConflicts: res.downstreamConflicts,
        delayClaim: res.delayClaim,
      };

      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? {
                ...m,
                text: res.assistantText,
                recovery: updatedBundle,
                toolsUsedCount: (m.toolsUsedCount ?? 2) + res.steps.length,
              }
            : m
        )
      );

      if (historyId) {
        setHistory((prev) =>
          prev.map((h) =>
            h.id === historyId
              ? {
                  ...h,
                  newPnr: res.alternateFlight.new_pnr || h.newPnr,
                  claimId: res.delayClaim.claim_id || h.claimId,
                  bundle: updatedBundle,
                }
              : h
          )
        );
      }
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      onGatewayStatusChange(false);
      setBookingErrorByMsg((prev) => ({
        ...prev,
        [msgId]: `Could not confirm ${selectedFlightNumber} (${detail}). Check that the backend gateway is running and try again.`,
      }));
    } finally {
      setBookingOptionKey(null);
    }
  }

  function loadHistoryRecord(item: RescueSessionRecord) {
    if (busy) return;
    setMobileSidebarOpen(false);
    setMessages([
      {
        id: `u-hist-${item.id}`,
        role: "user",
        text: item.query,
        timestamp: item.timestamp,
      },
      {
        id: `a-hist-${item.id}`,
        role: "assistant",
        text: formatRecoverySummaryText(
          recoveryBundleToPassData(item.bundle)
        ).replace(/\n/g, " · "),
        timestamp: item.timestamp,
        recovery: item.bundle,
        historyId: item.id,
        sourceQuery: item.query,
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
  const envLlmKey =
    (import.meta.env.VITE_GEMINI_API_KEY ?? "").trim() ||
    (import.meta.env.VITE_GROQ_API_KEY ?? "").trim() ||
    (import.meta.env.VITE_ANTHROPIC_API_KEY ?? "").trim();
  const activeKey = llmKey.trim() || envLlmKey;
  const activeProvider = detectLlmProvider(activeKey, llmProviderPref);
  const hasServerAi = Boolean(
    serverAi?.gemini_configured || serverAi?.groq_configured
  );
  const hasLlmKey = Boolean(activeProvider) || hasServerAi;
  const serverGroqLabel = serverAi?.groq_model
    ? `Groq · ${serverAi.groq_model} (Server)`
    : "Groq (Server)";
  const serverModelLabel =
    llmProviderPref === "groq" && serverAi?.groq_configured
      ? serverGroqLabel
      : serverAi?.gemini_configured && serverAi?.groq_configured
        ? "Gemini + Groq (Server .env)"
        : serverAi?.gemini_configured
          ? "Gemini 2.5 Flash (Server)"
          : serverAi?.groq_configured
            ? serverGroqLabel
            : "Auto Planner (Zero-Key)";
  const activeModelLabel =
    activeProvider === "gemini"
      ? "Gemini 2.5 Flash"
      : activeProvider === "groq"
        ? `Groq · ${serverAi?.groq_model || "gpt-oss-120b"}`
        : activeProvider === "anthropic"
          ? "Claude Opus 5.5"
          : serverModelLabel;

  return (
    <div className="app-shell">
      {/* Element 1 (Left) & Element 2–5 (Right) Single-Line SaaS Top Header */}
      <header className="app-topbar">
        <div className="app-topbar-left">
          <button
            type="button"
            className="mobile-menu-btn"
            aria-label="Open workspace sidebar"
            onClick={() => setMobileSidebarOpen(true)}
          >
            <Menu size={17} />
          </button>

          <div className="app-brand">
            <span className="app-brand-dot" aria-hidden="true">
              <Plane size={14} />
            </span>
            <span className="app-brand-name">Recovery Desk</span>
          </div>

          <button
            type="button"
            className="back-home-btn"
            onClick={onNavigateLanding}
            title="Return to TripRescue AI landing page"
          >
            <ArrowLeft size={14} />
            <span>Home</span>
          </button>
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

          <button
            type="button"
            className="gateway-status-btn"
            onClick={() => void refreshGatewayHealth()}
            title={`${GRAFT_GATEWAY_LABEL}: ${
              gatewayUp === true
                ? "Online"
                : gatewayUp === false
                  ? "Offline"
                  : "Checking"
            } — click to refresh`}
          >
            <span
              className={`status-dot ${
                checkingHealth || gatewayUp === null
                  ? "warn"
                  : gatewayUp
                    ? "online"
                    : "alert"
              }`}
            />
            <span>Gateway</span>
          </button>

          <button
            type="button"
            className={`trace-toggle-btn ${showArchitecture ? "active" : ""}`}
            onClick={() => setShowArchitecture(true)}
            title="Inspect live Graftcode WebSocket, /mcp, and Cursor/Claude Desktop configs"
          >
            <Layers size={14} />
            <span>3 Clients</span>
          </button>

          <button
            type="button"
            className={`trace-toggle-btn ${showTrace ? "active" : ""}`}
            onClick={() => setShowTrace((v) => !v)}
            aria-expanded={showTrace}
          >
            {showTrace ? (
              <PanelRightClose size={14} />
            ) : (
              <PanelRightOpen size={14} />
            )}
            <span>Trace</span>
            <span className="trace-count mono">
              {completedCount}/{trace.length}
            </span>
          </button>

          <div className="settings-popover-anchor" ref={settingsRef}>
            <button
              type="button"
              className={`settings-icon-btn ${showSettingsMenu ? "active" : ""}`}
              onClick={() => {
                setKeyDraft(llmKey);
                setShowSettingsMenu((v) => !v);
              }}
              aria-label="Workspace settings and developer options"
              aria-expanded={showSettingsMenu}
              title="Settings: AI Model (Gemini / Claude), Transport & Vision"
            >
              <Settings size={16} />
            </button>

            {showSettingsMenu && (
              <div
                className="settings-popover"
                role="dialog"
                aria-label="Developer and planner settings"
              >
                <div className="settings-popover-head">
                  <span>Workspace Settings</span>
                  <button
                    type="button"
                    className="icon-close-btn"
                    onClick={() => setShowSettingsMenu(false)}
                    aria-label="Close settings"
                  >
                    <X size={14} />
                  </button>
                </div>

                {/* Gateway Port & Vision Link */}
                <div className="settings-group">
                  <div className="settings-group-label">Gateway &amp; Vision</div>
                  <div className="settings-row-box">
                    <div className="settings-gateway-meta">
                      <span
                        className={`status-dot ${
                          gatewayUp ? "online" : gatewayUp === false ? "alert" : "warn"
                        }`}
                      />
                      <span className="settings-gateway-name">
                        {GRAFT_GATEWAY_LABEL}{" "}
                        <span className="mono settings-port-tag">
                          {GRAFT_GATEWAY_LABEL === "Gateway :80" ? ":80" : "HTTPS"}
                        </span>
                      </span>
                      <span className="settings-status-pill">
                        {gatewayUp ? "Online" : gatewayUp === false ? "Offline" : "Checking"}
                      </span>
                    </div>
                    <div className="settings-gateway-actions">
                      <button
                        type="button"
                        className="settings-inline-btn"
                        onClick={() => void refreshGatewayHealth()}
                        title="Refresh gateway health"
                      >
                        <RefreshCw size={12} className={checkingHealth ? "spin" : ""} />
                      </button>
                      <a
                        className="settings-vision-link"
                        href={GRAFT_VISION_URL}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <span>Vision</span>
                        <ExternalLink size={12} />
                      </a>
                    </div>
                  </div>
                </div>

                {/* Backend Transport Mode */}
                <div className="settings-group">
                  <div className="settings-group-label">Backend Transport</div>
                  <div
                    className="transport-switch"
                    role="group"
                    aria-label="Backend transport"
                  >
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
                </div>

                {/* Planner Mode & Server/Browser Keys */}
                <div className="settings-group">
                  <div className="settings-group-head">
                    <span className="settings-group-label">AI Planner</span>
                    <span className="settings-planner-badge">
                      <Bot size={12} />
                      <span>{activeModelLabel}</span>
                    </span>
                  </div>
                  <div className="server-ai-status-box">
                    <span>Server .env:</span>
                    <span className="mono">
                      Gemini {serverAi?.gemini_configured ? "Ready" : "Off"} · Groq{" "}
                      {serverAi?.groq_configured ? "Ready" : "Off"}
                    </span>
                  </div>
                  <p className="key-popover-copy">
                    Uses backend <code>.env</code> keys automatically when set.
                    Optional tab override accepts{" "}
                    <strong>Gemini</strong> (<code>AIza...</code>),{" "}
                    <strong>Groq</strong> (<code>gsk_...</code>), or{" "}
                    <strong>Claude</strong> (<code>sk-ant-...</code>).
                  </p>
                  <div
                    className="provider-pref-row"
                    role="group"
                    aria-label="LLM provider preference"
                  >
                    {(["auto", "gemini", "groq", "anthropic"] as const).map(
                      (pref) => (
                        <button
                          key={pref}
                          type="button"
                          className={`provider-pref-btn ${
                            llmProviderPref === pref ? "active" : ""
                          }`}
                          onClick={() => {
                            setLlmProviderPref(pref);
                            try {
                              sessionStorage.setItem(LLM_PROVIDER_STORAGE, pref);
                            } catch {
                              // Ignore storage errors.
                            }
                          }}
                        >
                          {pref === "auto"
                            ? "Auto"
                            : pref === "gemini"
                              ? "Gemini"
                              : pref === "groq"
                                ? "Groq"
                                : "Claude"}
                        </button>
                      )
                    )}
                  </div>
                  <form onSubmit={saveLlmKey} className="key-popover-form">
                    <div className="key-input-wrap">
                      <KeyRound size={13} className="key-input-icon" />
                      <input
                        type="password"
                        className="key-popover-input"
                        value={keyDraft}
                        onChange={(e) => setKeyDraft(e.target.value)}
                        placeholder="AIza... (Gemini), gsk_... (Groq), sk-ant-..."
                        autoComplete="off"
                      />
                    </div>
                    <div className="key-popover-actions">
                      <button type="submit" className="key-save-btn">
                        Save key
                      </button>
                      {llmKey.trim() && (
                        <button
                          type="button"
                          className="key-clear-btn"
                          onClick={clearLlmKey}
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </form>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main 3-Zone Light Workspace */}
      <div
        className={`app-workspace ${showTrace ? "with-trace" : "without-trace"}`}
      >
        {/* Fixed Left Sidebar: Session Rescues + Dynamic Tool Presets Only */}
        <aside className={`app-sidebar ${mobileSidebarOpen ? "open" : ""}`}>
          <div className="sidebar-mobile-head">
            <span>Workspace</span>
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
            <div className="sidebar-section-title">
              <History size={13} />
              <span>Session Rescues ({history.length})</span>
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
                      PNR <span className="mono">{item.newPnr}</span> ·{" "}
                      {item.timestamp}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="sidebar-section">
            <div className="sidebar-section-title">Dynamic Tool Presets</div>
            <div className="sidebar-scenarios">
              {DYNAMIC_PROMPT_EXAMPLES.map((ex) => (
                <button
                  key={ex.label}
                  type="button"
                  className="sidebar-scenario-btn"
                  disabled={busy}
                  onClick={() => void executePrompt(ex.prompt)}
                >
                  <div className="sidebar-scenario-top">
                    <span>{ex.label}</span>
                    <span className="preset-count-pill mono">{ex.toolCount}</span>
                  </div>
                  <div className="sidebar-scenario-sub">“{ex.prompt}”</div>
                </button>
              ))}
            </div>
          </div>
        </aside>

        {mobileSidebarOpen && (
          <div
            className="sidebar-backdrop"
            onClick={() => setMobileSidebarOpen(false)}
            aria-hidden="true"
          />
        )}

        {/* Center Main Chat Container */}
        <section className="chat-workspace" aria-label="TripRescue AI Chatbot">
          <div className="chat-scroll-region">
            <div className="chat-thread">
              {!hasUserMessages && (
                <div className="chat-onboarding-card">
                  <div className="onboarding-head">
                    <span className="onboarding-badge">
                      <Sparkles size={13} />
                      {hasLlmKey
                        ? `${activeModelLabel} · Live Agent`
                        : "Built-in Auto Planner · Zero-Key Ready"}
                    </span>
                    <span className="mono onboarding-endpoint">
                      {mode === "mcp-http" ? GRAFT_MCP_URL : GRAFT_WS_URL}
                    </span>
                  </div>

                  <h1 className="onboarding-title">
                    Rescue a disrupted flight, sync hotel check-in, and file DGCA claims
                  </h1>
                  <p className="onboarding-copy">
                    Type or speak your PNR, flight number, or what happened in Hinglish or English — or tap a sample trip below to start.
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
                            {route.originCode} → {route.destCode} ·{" "}
                            {route.flightNumber}
                          </span>
                          <span
                            className={`starter-status-pill ${
                              route.isCancelled ? "cancelled" : "delayed"
                            }`}
                          >
                            {route.statusLabel}
                          </span>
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
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                    className={`message-row ${msg.role}`}
                  >
                    <div
                      className={`message-bubble ${msg.role} ${
                        msg.isError ? "error" : ""
                      }`}
                    >
                      <div className="message-meta-row">
                        <div className="message-sender-group">
                          <span className="message-sender">
                            {msg.role === "user" ? "Traveller" : "TripRescue AI"}
                          </span>
                          {msg.orchestrator && (
                            <span className="orchestrator-pill mono">
                              {msg.orchestrator === "gemini-2-5-flash"
                                ? msg.orchestratorModel === "gemini-2.5-flash-lite"
                                  ? "Gemini 2.5 Flash-Lite"
                                  : "Gemini 2.5 Flash"
                                : msg.orchestrator === "groq-llama-3-3-70b"
                                  ? msg.orchestratorModel
                                    ? `Groq · ${msg.orchestratorModel}`
                                    : "Groq"
                                  : msg.orchestrator === "claude-opus-5-5"
                                    ? "Claude Opus 5.5"
                                    : "Auto Planner"}
                              {typeof msg.toolsUsedCount === "number"
                                ? ` · ${msg.toolsUsedCount} tool${
                                    msg.toolsUsedCount === 1 ? "" : "s"
                                  }`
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
                          {hasLlmKey && (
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
                              Run via built-in fallback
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

                      {msg.recovery && msg.recovery.flightStatus?.found && (() => {
                        const passData = recoveryBundleToPassData(msg.recovery!);
                        return (
                        <div className="recovery-bundle">
                          <div className="bundle-header">
                            <div className="bundle-title-group">
                              <span className="bundle-title">
                                Trip Recovery Receipt
                              </span>
                              <span className="bundle-sub">
                                Passenger: {msg.recovery.flightStatus.passenger_name}{" "}
                                · {msg.recovery.flightStatus.origin_code} →{" "}
                                {msg.recovery.flightStatus.destination_code}
                              </span>
                            </div>

                            <button
                              type="button"
                              className="copy-itinerary-btn"
                              onClick={() =>
                                void copyText(
                                  `summary-${msg.id}`,
                                  formatRecoverySummaryText(passData)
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
                                <span className="mono">
                                  {msg.recovery.flightStatus.pnr}
                                </span>
                              </div>
                              <div className="cell-note">
                                {msg.recovery.flightStatus.reason}
                              </div>
                            </div>

                            {msg.recovery.alternateFlight && (
                              <div className="bundle-cell">
                                <div className="cell-label">
                                  <CheckCircle2 size={13} />
                                  <span>
                                    {msg.recovery.alternateFlight.booked_flight_number
                                      ? "Rebooked Flight"
                                      : "Alternate Flights"}
                                  </span>
                                </div>
                                {msg.recovery.alternateFlight.booked_flight_number ? (
                                  <>
                                    <div className="cell-main">
                                      {msg.recovery.alternateFlight.booked_airline}{" "}
                                      <span className="mono">
                                        {
                                          msg.recovery.alternateFlight
                                            .booked_flight_number
                                        }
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
                                      ·{" "}
                                      <span className="mono">
                                        {formatTimeShort(
                                          msg.recovery.alternateFlight
                                            .departure_time
                                        )}{" "}
                                        →{" "}
                                        {formatTimeShort(
                                          msg.recovery.alternateFlight
                                            .arrival_time
                                        )}
                                      </span>
                                    </div>
                                    <div className="cell-note">
                                      Seat {msg.recovery.alternateFlight.seat_number} ·{" "}
                                      {msg.recovery.alternateFlight
                                        .fare_difference_inr === 0
                                        ? "No extra charge (₹0)"
                                        : `Fare diff +₹${msg.recovery.alternateFlight.fare_difference_inr.toLocaleString(
                                            "en-IN"
                                          )}`}
                                    </div>
                                  </>
                                ) : (
                                  <>
                                    <div className="cell-main">
                                      {
                                        msg.recovery.alternateFlight.options
                                          .length
                                      }{" "}
                                      options ready
                                    </div>
                                    <div className="cell-sub">
                                      Earliest:{" "}
                                      <span className="mono">
                                        {
                                          msg.recovery.alternateFlight.options[0]
                                            ?.flight_number
                                        }
                                      </span>{" "}
                                      at{" "}
                                      <span className="mono">
                                        {formatTimeShort(
                                          msg.recovery.alternateFlight
                                            .departure_time
                                        )}
                                      </span>
                                    </div>
                                    <div className="cell-note">
                                      {msg.recovery.alternateFlight.requires_approval
                                        ? "Free seats full — choose an option below"
                                        : "Pick a flight and seat below to confirm"}
                                    </div>
                                  </>
                                )}
                              </div>
                            )}

                            {msg.recovery.hotelCheckin ? (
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
                                        msg.recovery!.hotelCheckin!
                                          .confirmation_code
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
                            ) : (
                              msg.recovery.alternateFlight &&
                              !msg.recovery.alternateFlight
                                .booked_flight_number && (
                                <div className="bundle-cell pending-cell">
                                  <div className="cell-label">
                                    <Building2 size={13} />
                                    <span>Hotel Check-in</span>
                                  </div>
                                  <div className="cell-main">
                                    {msg.recovery.flightStatus.hotel_name}
                                  </div>
                                  <div className="cell-sub">
                                    Currently{" "}
                                    <span className="mono">
                                      {formatTimeShort(
                                        msg.recovery.flightStatus
                                          .original_checkin
                                      )}
                                    </span>{" "}
                                    · {msg.recovery.flightStatus.hotel_booking_id}
                                  </div>
                                  <div className="cell-note">
                                    Shifts automatically (+45m after landing) once you pick a flight
                                  </div>
                                </div>
                              )
                            )}

                            {msg.recovery.delayClaim ? (
                              <div className="bundle-cell">
                                <div className="cell-label">
                                  <ReceiptIndianRupee size={13} />
                                  <span>DGCA Claim Filed</span>
                                </div>
                                <div className="cell-main mono">
                                  INR{" "}
                                  {msg.recovery.delayClaim.eligible_amount_inr.toLocaleString(
                                    "en-IN"
                                  )}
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

                                {msg.recovery.delayClaim.eligibility_checks &&
                                  msg.recovery.delayClaim.eligibility_checks
                                    .length > 0 && (
                                    <div className="dgca-breakdown-wrap">
                                      <button
                                        type="button"
                                        className="dgca-why-btn"
                                        aria-expanded={Boolean(
                                          expandedDgca[msg.id]
                                        )}
                                        onClick={() =>
                                          setExpandedDgca((prev) => ({
                                            ...prev,
                                            [msg.id]: !prev[msg.id],
                                          }))
                                        }
                                      >
                                        <Scale size={12} />
                                        <span>
                                          {expandedDgca[msg.id]
                                            ? "Hide DGCA rules"
                                            : "Why you qualify (DGCA rules)"}
                                        </span>
                                        <ChevronDown
                                          size={12}
                                          className={
                                            expandedDgca[msg.id] ? "rotated" : ""
                                          }
                                        />
                                      </button>

                                      {expandedDgca[msg.id] && (
                                        <div className="dgca-checklist-box">
                                          {msg.recovery.delayClaim.rule_citation && (
                                            <div className="dgca-citation mono">
                                              {
                                                msg.recovery.delayClaim
                                                  .rule_citation
                                              }
                                            </div>
                                          )}
                                          <ul className="dgca-check-list">
                                            {msg.recovery.delayClaim.eligibility_checks.map(
                                              (chk) => (
                                                <li
                                                  key={chk.label}
                                                  className={`dgca-check-item ${
                                                    chk.met ? "met" : "info"
                                                  }`}
                                                >
                                                  <span className="dgca-check-icon">
                                                    {chk.met ? (
                                                      <Check size={11} />
                                                    ) : (
                                                      <ShieldAlert size={11} />
                                                    )}
                                                  </span>
                                                  <div>
                                                    <div className="dgca-check-label">
                                                      {chk.label}
                                                    </div>
                                                    <div className="dgca-check-detail">
                                                      {chk.detail}
                                                    </div>
                                                  </div>
                                                </li>
                                              )
                                            )}
                                          </ul>
                                          <a
                                            href={
                                              msg.recovery.delayClaim
                                                .airsewa_url ||
                                              "https://airsewa.gov.in/"
                                            }
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="airsewa-inline-link"
                                          >
                                            <span>
                                              File or track grievance on AirSewa
                                            </span>
                                            <ExternalLink size={11} />
                                          </a>
                                        </div>
                                      )}
                                    </div>
                                  )}
                              </div>
                            ) : (
                              msg.recovery.alternateFlight &&
                              !msg.recovery.alternateFlight
                                .booked_flight_number && (
                                <div className="bundle-cell pending-cell">
                                  <div className="cell-label">
                                    <ReceiptIndianRupee size={13} />
                                    <span>DGCA Compensation</span>
                                  </div>
                                  <div className="cell-main mono">
                                    {msg.recovery.flightStatus.status ===
                                    "CANCELLED"
                                      ? `Up to INR ${msg.recovery.flightStatus.ticket_price_inr.toLocaleString(
                                          "en-IN"
                                        )}`
                                      : "INR 500 Meal Care"}
                                  </div>
                                  <div className="cell-sub">
                                    {msg.recovery.flightStatus.status ===
                                    "CANCELLED"
                                      ? "Cancellation claim + ₹500 meal care"
                                      : `Delay relief (or ₹${msg.recovery.flightStatus.ticket_price_inr.toLocaleString(
                                          "en-IN"
                                        )} refund)`}
                                  </div>
                                  <div className="cell-note">
                                    Files automatically once you book your flight
                                  </div>
                                </div>
                              )
                            )}

                            {msg.recovery.cabReschedule && (
                              <div className="bundle-cell">
                                <div className="cell-label">
                                  <Car size={13} />
                                  <span>Airport Cab Shifted</span>
                                </div>
                                <div className="cell-main mono">
                                  Pickup{" "}
                                  {formatTimeShort(
                                    msg.recovery.cabReschedule.pickup_time
                                  )}{" "}
                                  → Hotel{" "}
                                  {formatTimeShort(
                                    msg.recovery.cabReschedule
                                      .estimated_hotel_arrival
                                  )}
                                </div>
                                <div className="cell-sub">
                                  <button
                                    type="button"
                                    className="inline-copy-pill mono"
                                    onClick={() =>
                                      void copyText(
                                        `cab-${msg.id}`,
                                        msg.recovery!.cabReschedule!
                                          .cab_booking_id
                                      )
                                    }
                                    title="Copy cab booking ID"
                                  >
                                    {msg.recovery.cabReschedule.cab_booking_id}
                                    {copiedId === `cab-${msg.id}` ? (
                                      <Check size={11} />
                                    ) : (
                                      <Copy size={11} />
                                    )}
                                  </button>{" "}
                                  · {msg.recovery.cabReschedule.pickup_point}
                                </div>
                                <div className="cell-note">
                                  {msg.recovery.cabReschedule.pickup_window_note}
                                </div>
                              </div>
                            )}

                            {msg.recovery.downstreamConflicts && (
                              <div className="bundle-cell">
                                <div className="cell-label">
                                  <CalendarClock size={13} />
                                  <span>Schedule &amp; Conflict Guard</span>
                                </div>
                                <div className="cell-main">
                                  {msg.recovery.downstreamConflicts
                                    .conflict_count === 0
                                    ? "All downstream windows clear"
                                    : `${msg.recovery.downstreamConflicts.conflict_count} downstream schedule alert${
                                        msg.recovery.downstreamConflicts
                                          .conflict_count === 1
                                          ? ""
                                          : "s"
                                      }`}
                                </div>
                                <div className="cell-sub mono">
                                  Landing shift{" "}
                                  {msg.recovery.downstreamConflicts
                                    .arrival_shift_minutes >= 0
                                    ? `+${msg.recovery.downstreamConflicts.arrival_shift_minutes}m`
                                    : `${msg.recovery.downstreamConflicts.arrival_shift_minutes}m`}{" "}
                                  · Hotel ETA{" "}
                                  {formatTimeShort(
                                    msg.recovery.downstreamConflicts
                                      .projected_hotel_checkin
                                  )}
                                </div>
                                <ul className="conflict-mini-list">
                                  {msg.recovery.downstreamConflicts.conflicts.map(
                                    (c) => (
                                      <li
                                        key={`${c.category}-${c.title}`}
                                        className={`conflict-mini-item ${c.severity}`}
                                      >
                                        <span className="conflict-mini-title">
                                          {c.title}
                                        </span>
                                        <span className="conflict-mini-detail">
                                          {c.detail}
                                        </span>
                                      </li>
                                    )
                                  )}
                                </ul>
                              </div>
                            )}
                          </div>

                          {msg.recovery.alternateFlight &&
                            msg.recovery.alternateFlight.options.length > 0 && (() => {
                              const altFlight = msg.recovery!.alternateFlight!;
                              const isBooked = Boolean(
                                altFlight.booked_flight_number
                              );
                              const isPickerOpen =
                                !isBooked || Boolean(expandedOptions[msg.id]);

                              return (
                                <div className="bundle-options-drawer">
                                  {isBooked && (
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
                                        {isPickerOpen
                                          ? "Hide alternate flights"
                                          : `Compare or switch flight (${altFlight.options.length} options)`}
                                      </span>
                                      <ChevronDown
                                        size={14}
                                        className={
                                          isPickerOpen ? "rotated" : ""
                                        }
                                      />
                                    </button>
                                  )}

                                  {isPickerOpen && (
                                    <>
                                      {!isBooked && altFlight.requires_approval ? (
                                        <div
                                          className="options-approval-banner"
                                          role="status"
                                        >
                                          <ShieldAlert size={16} />
                                          <div>
                                            <strong>
                                              Free replacement seats are full
                                            </strong>{" "}
                                            — choose an available option below
                                            to confirm your seat and update your
                                            hotel check-in.
                                          </div>
                                        </div>
                                      ) : (
                                        <div className="options-picker-header">
                                          <div className="options-picker-title">
                                            {isBooked
                                              ? "Available alternate flights"
                                              : "Choose your new flight"}
                                          </div>
                                          <div className="options-picker-sub">
                                            {isBooked
                                              ? `Currently booked on ${altFlight.booked_airline} ${altFlight.booked_flight_number}. Switch anytime — your hotel check-in updates automatically.`
                                              : "Pick a flight and seat below. Your hotel check-in and claim update automatically."}
                                          </div>
                                        </div>
                                      )}

                                      {bookingErrorByMsg[msg.id] && (
                                        <div
                                          className="option-inline-error"
                                          role="alert"
                                        >
                                          {bookingErrorByMsg[msg.id]}
                                        </div>
                                      )}

                                      <div className="flight-options-list">
                                        {altFlight.options.map((opt) => {
                                          const seats =
                                            opt.available_seats &&
                                            opt.available_seats.length > 0
                                              ? opt.available_seats
                                              : [
                                                  "12A (Window)",
                                                  "12C (Aisle)",
                                                  "14F (Window)",
                                                ];
                                          const isThisBooked =
                                            isBooked &&
                                            opt.flight_number ===
                                              altFlight.booked_flight_number;
                                          const chosenSeat =
                                            selectedSeats[msg.id]?.[
                                              opt.flight_number
                                            ] ??
                                            (isThisBooked &&
                                            altFlight.seat_number
                                              ? altFlight.seat_number
                                              : seats[0]);
                                          const isSameSeatBooked =
                                            isThisBooked &&
                                            chosenSeat === altFlight.seat_number;
                                          const isThisBooking =
                                            bookingOptionKey ===
                                            `${msg.id}:${opt.flight_number}`;
                                          const anyBookingBusy =
                                            Boolean(bookingOptionKey) || busy;
                                          const hours = Math.floor(
                                            opt.duration_minutes / 60
                                          );
                                          const mins =
                                            opt.duration_minutes % 60;
                                          const projectedCheckin =
                                            formatTimeShort(
                                              computeCheckinWindow(
                                                opt.arrival_time
                                              )
                                            );

                                          return (
                                            <div
                                              key={opt.flight_number}
                                              className={`flight-option-card ${
                                                isThisBooked ? "booked" : ""
                                              }`}
                                            >
                                              <div className="flight-opt-top">
                                                <div className="flight-opt-main">
                                                  <div className="flight-opt-carrier">
                                                    {opt.airline}{" "}
                                                    <span className="mono">
                                                      {opt.flight_number}
                                                    </span>
                                                  </div>
                                                  <div className="flight-opt-window mono">
                                                    {formatTimeShort(
                                                      opt.departure_time
                                                    )}{" "}
                                                    →{" "}
                                                    {formatTimeShort(
                                                      opt.arrival_time
                                                    )}{" "}
                                                    · {hours}h {mins}m
                                                  </div>
                                                </div>

                                                <span
                                                  className={`flight-opt-fare-pill mono ${
                                                    opt.fare_difference_inr === 0
                                                      ? "free"
                                                      : "paid"
                                                  }`}
                                                >
                                                  {opt.fare_difference_inr === 0
                                                    ? "No extra charge (₹0)"
                                                    : `+₹${opt.fare_difference_inr.toLocaleString(
                                                        "en-IN"
                                                      )}`}
                                                </span>
                                              </div>

                                              <div className="flight-opt-meta">
                                                <span className="flight-opt-hotel-preview">
                                                  Hotel check-in shifts to{" "}
                                                  <span className="mono">
                                                    {projectedCheckin}
                                                  </span>
                                                </span>
                                                <span>
                                                  · {opt.seats_left} seats left
                                                </span>
                                              </div>

                                              <div className="flight-opt-bottom">
                                                <div
                                                  className="seat-chip-group"
                                                  role="group"
                                                  aria-label={`Select seat for ${opt.flight_number}`}
                                                >
                                                  <span className="seat-chip-label">
                                                    Seat:
                                                  </span>
                                                  {seats.map((seat) => {
                                                    const isSelected =
                                                      chosenSeat === seat;
                                                    return (
                                                      <button
                                                        key={seat}
                                                        type="button"
                                                        className={`seat-chip ${
                                                          isSelected
                                                            ? "selected"
                                                            : ""
                                                        }`}
                                                        disabled={anyBookingBusy}
                                                        aria-pressed={
                                                          isSelected
                                                        }
                                                        onClick={() =>
                                                          handleSelectSeatForOption(
                                                            msg.id,
                                                            opt.flight_number,
                                                            seat
                                                          )
                                                        }
                                                      >
                                                        {seat}
                                                      </button>
                                                    );
                                                  })}
                                                </div>

                                                <button
                                                  type="button"
                                                  className={`book-flight-btn ${
                                                    isSameSeatBooked
                                                      ? "confirmed"
                                                      : isBooked &&
                                                          !isThisBooked
                                                        ? "secondary"
                                                        : ""
                                                  }`}
                                                  disabled={
                                                    anyBookingBusy ||
                                                    isSameSeatBooked
                                                  }
                                                  aria-busy={isThisBooking}
                                                  onClick={() =>
                                                    void handleBookAlternateOption(
                                                      msg.id,
                                                      msg.historyId,
                                                      msg.sourceQuery,
                                                      msg.recovery!,
                                                      opt.flight_number,
                                                      chosenSeat
                                                    )
                                                  }
                                                >
                                                  {isThisBooking ? (
                                                    <>
                                                      <Loader2
                                                        size={13}
                                                        className="spin"
                                                      />
                                                      <span>
                                                        Booking &amp; updating hotel...
                                                      </span>
                                                    </>
                                                  ) : isSameSeatBooked ? (
                                                    <>
                                                      <Check size={13} />
                                                      <span>
                                                        Booked ·{" "}
                                                        {
                                                          chosenSeat.split(
                                                            " "
                                                          )[0]
                                                        }
                                                      </span>
                                                    </>
                                                  ) : isThisBooked ? (
                                                    <span>
                                                      Update Seat to{" "}
                                                      {chosenSeat.split(" ")[0]}
                                                    </span>
                                                  ) : isBooked ? (
                                                    <span>
                                                      Switch to This Flight
                                                    </span>
                                                  ) : (
                                                    <span>
                                                      Book This Flight
                                                    </span>
                                                  )}
                                                </button>
                                              </div>
                                            </div>
                                          );
                                        })}
                                      </div>
                                    </>
                                  )}
                                </div>
                              );
                            })()}

                          <div className="bundle-actions-bar">
                            <span className="bundle-actions-label">
                              Share or save your plan
                            </span>
                            <div className="bundle-actions-row">
                              <a
                                href={buildWhatsAppShareUrl(passData)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="bundle-action-btn whatsapp"
                              >
                                <MessageCircle size={14} />
                                <span>Share on WhatsApp</span>
                              </a>

                              {msg.recovery.hotelCheckin && (
                                <a
                                  href={buildHotelMailtoUrl(passData)}
                                  className="bundle-action-btn email"
                                >
                                  <Mail size={14} />
                                  <span>Email Hotel Front Desk</span>
                                </a>
                              )}

                              <button
                                type="button"
                                className="bundle-action-btn pdf"
                                onClick={() => saveRescuePassPdf(passData)}
                              >
                                <FileDown size={14} />
                                <span>Save Rescue Pass (PDF)</span>
                              </button>
                            </div>
                          </div>
                        </div>
                        );
                      })()}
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
                          : hasLlmKey
                            ? `${activeModelLabel} is selecting steps...`
                            : "Planning recovery steps..."}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              <div ref={chatEndRef} />
            </div>
          </div>

          {/* Elevated Unified Bottom Command Bar (Zero duplicate suggestion chips) */}
          <div className="composer-dock">
            {voiceListening && (
              <div className="voice-live-banner" role="status" aria-live="polite">
                <span className="voice-pulse-dot" aria-hidden="true" />
                <span>
                  Listening in{" "}
                  <strong className="mono">
                    {voiceLang === "en-IN" ? "Hinglish (EN-IN)" : "Hindi (HI-IN)"}
                  </strong>{" "}
                  — speak your PNR, flight, or disruption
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

            <form
              className={`composer-form ${voiceListening ? "listening" : ""}`}
              onSubmit={handleComposerSubmit}
            >
              <input
                ref={inputRef}
                type="text"
                className="composer-input"
                value={composerInput}
                onChange={(e) => {
                  if (voiceError) clearVoiceError();
                  setComposerInput(e.target.value);
                }}
                placeholder="Enter PNR, flight number, or describe your disruption in Hinglish or English..."
                disabled={busy}
                aria-label="Enter PNR, flight number, or describe your disruption"
              />

              <div className="composer-right-controls">
                <button
                  type="button"
                  className="voice-lang-btn mono"
                  disabled={busy || voiceListening}
                  onClick={() =>
                    setVoiceLang((prev) =>
                      prev === "en-IN" ? "hi-IN" : "en-IN"
                    )
                  }
                  title="Switch speech recognition language (EN-IN or HI-IN)"
                >
                  {voiceLang === "en-IN" ? "EN-IN" : "HI-IN"}
                </button>

                <button
                  type="button"
                  className={`voice-mic-btn ${
                    voiceListening ? "listening" : ""
                  } ${!voiceSupported ? "unsupported" : ""}`}
                  disabled={busy}
                  onClick={voiceListening ? stopListening : startListening}
                  aria-pressed={voiceListening}
                  aria-label={
                    voiceListening
                      ? "Stop voice input"
                      : "Start Hinglish or English voice input"
                  }
                  title={
                    !voiceSupported
                      ? "Voice input not supported in this browser"
                      : voiceListening
                        ? "Stop listening"
                        : "Speak flight number or Hinglish query"
                  }
                >
                  {voiceListening ? <Square size={13} /> : <Mic size={15} />}
                  {voiceListening && (
                    <span className="composer-mic-pulse" aria-hidden="true" />
                  )}
                </button>

                <button
                  type="submit"
                  className="composer-send-btn"
                  disabled={busy || !composerInput.trim()}
                >
                  <Send size={14} />
                  <span>{busy ? "Running..." : "Send"}</span>
                </button>
              </div>
            </form>
          </div>
        </section>

        {/* Right Telemetry Panel: Live Method Chain */}
        {showTrace && (
          <aside className="trace-drawer" aria-label="Live Method Chain telemetry">
            <div className="trace-drawer-head">
              <div className="trace-title-row">
                <Activity size={15} className="trace-title-icon" />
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
                {discoveredTools.length} tools ready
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
                const isExpanded = Boolean(expandedJson[step.id]);
                const payload = buildStepPayloadPreview(step, mode);
                return (
                  <div key={step.id} className={`timeline-item ${step.status}`}>
                    <span className="timeline-node" />

                    <div
                      className={`trace-step-card ${
                        isExpanded ? "expanded" : ""
                      }`}
                    >
                      <button
                        type="button"
                        className="trace-step-trigger"
                        onClick={() =>
                          setExpandedJson((prev) => ({
                            ...prev,
                            [step.id]: !prev[step.id],
                          }))
                        }
                        aria-expanded={isExpanded}
                      >
                        <div className="timeline-top">
                          <span className="timeline-fn-wrap">
                            {isExpanded ? (
                              <ChevronDown size={13} className="trace-chevron" />
                            ) : (
                              <ChevronRight
                                size={13}
                                className="trace-chevron"
                              />
                            )}
                            <span className="timeline-fn mono">
                              {step.methodName}()
                            </span>
                          </span>
                          <span className={`timeline-state mono ${step.status}`}>
                            {step.status === "pending" && "Pending"}
                            {step.status === "running" && "Running"}
                            {step.status === "done" &&
                              `Done · ${step.durationMs ?? 0}ms`}
                            {step.status === "error" && "Error"}
                          </span>
                        </div>

                        <div className="timeline-args">{step.argsPreview}</div>
                      </button>

                      {step.result !== undefined &&
                        typeof step.result === "object" &&
                        step.result !== null &&
                        "summary" in step.result && (
                          <div className="timeline-summary">
                            {String((step.result as { summary: unknown }).summary)}
                          </div>
                        )}

                      {step.error && (
                        <div className="timeline-summary signal-alert">
                          {step.error}
                        </div>
                      )}

                      {isExpanded && (
                        <pre className="json-raw mono">
                          {JSON.stringify(payload, null, 2)}
                        </pre>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </aside>
        )}
      </div>

      <ArchitectureModal
        isOpen={showArchitecture}
        onClose={() => setShowArchitecture(false)}
        gatewayUp={gatewayUp}
        trace={trace}
        activeMode={mode}
      />
    </div>
  );
}
