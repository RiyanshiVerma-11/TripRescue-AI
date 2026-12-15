import { FormEvent, useEffect, useState } from "react";
import {
  Building2,
  CheckCircle2,
  ExternalLink,
  Plane,
  ReceiptIndianRupee,
  Send,
  ShieldCheck,
} from "lucide-react";
import {
  checkGatewayHealth,
  RecoveryBundle,
  runTripRescueChain,
  TraceStep,
  TransportMode,
} from "./graft/client";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  recovery?: RecoveryBundle;
  isError?: boolean;
}

const SAMPLE_PROMPTS = [
  "Meri Delhi se Bangalore wali flight cancel ho gayi, sab manage kar do",
  "Mumbai se Goa wali flight delay ho gayi, hotel aur claim manage karo",
  "Hyderabad se Kolkata flight cancel — rebook + hotel + claim",
];

const INITIAL_TRACE: TraceStep[] = [
  {
    id: "step-1",
    methodName: "check_flight_status",
    argsPreview: "Awaiting disruption prompt...",
    status: "pending",
  },
  {
    id: "step-2",
    methodName: "find_alternate_flights",
    argsPreview: "Awaiting route & disrupted flight...",
    status: "pending",
  },
  {
    id: "step-3",
    methodName: "update_hotel_checkin",
    argsPreview: "Awaiting new arrival window...",
    status: "pending",
  },
  {
    id: "step-4",
    methodName: "file_delay_claim",
    argsPreview: "Awaiting PNR & claim classification...",
    status: "pending",
  },
];

function formatTimeShort(iso: string): string {
  const match = iso.match(/T(\d{2}:\d{2})/);
  return match ? match[1] : iso;
}

function buildHinglishSummary(bundle: RecoveryBundle): string {
  const { flightStatus, alternateFlight, hotelCheckin, delayClaim } = bundle;
  return [
    `Sab manage ho gaya! Aapki ${flightStatus.airline} ${flightStatus.flight_number} (${flightStatus.origin_code} -> ${flightStatus.destination_code}, PNR ${flightStatus.pnr}) ${flightStatus.status} thi.`,
    alternateFlight
      ? `Nayi flight ${alternateFlight.booked_airline} ${alternateFlight.booked_flight_number} (PNR ${alternateFlight.new_pnr}, Seat ${alternateFlight.seat_number}) book kar di gayi hai — departure ${formatTimeShort(alternateFlight.departure_time)}, fare difference INR ${alternateFlight.fare_difference_inr}.`
      : "",
    hotelCheckin
      ? `${hotelCheckin.hotel_name} me check-in ${formatTimeShort(hotelCheckin.updated_checkin)} par shift kar diya gaya (confirmation ${hotelCheckin.confirmation_code}, late fee waived).`
      : "",
    delayClaim
      ? `DGCA compensation claim ${delayClaim.claim_id} file ho gaya hai — INR ${delayClaim.eligible_amount_inr} (${delayClaim.payout_method}).`
      : "",
  ]
    .filter(Boolean)
    .join(" ");
}

export default function App() {
  const [input, setInput] = useState("");
  const [mode, setMode] = useState<TransportMode>("graft-ws");
  const [gatewayUp, setGatewayUp] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [trace, setTrace] = useState<TraceStep[]>(INITIAL_TRACE);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      text: "Namaste! Apni delayed ya cancelled flight batao (jaise Delhi se Bangalore), main khud 4 Graftcode backend methods chain karke nayi flight, late hotel check-in, aur compensation claim handle kar dunga.",
    },
  ]);

  useEffect(() => {
    void checkGatewayHealth().then(setGatewayUp);
  }, []);

  async function handlePrompt(text: string) {
    const trimmed = text.trim();
    if (!trimmed || busy) return;

    setInput("");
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
          text: `Backend se connect nahi ho paya (${detail}). Confirm karo ki trip_rescue_demo container port 80 par chal raha hai.`,
          isError: true,
        },
      ]);
    } finally {
      setBusy(false);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void handlePrompt(input);
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            <Plane size={20} />
          </div>
          <div>
            <h1 className="brand-title">TripRescue AI</h1>
            <p className="brand-subtitle">
              Flight disruption recovery chained via Python + Graftcode Gateway
            </p>
          </div>
        </div>

        <div className="topbar-meta">
          <div className="mode-toggle" role="group" aria-label="Transport mode">
            <button
              type="button"
              className={`mode-btn ${mode === "graft-ws" ? "active" : ""}`}
              onClick={() => setMode("graft-ws")}
              disabled={busy}
            >
              Graft WS (/ws)
            </button>
            <button
              type="button"
              className={`mode-btn ${mode === "mcp-http" ? "active" : ""}`}
              onClick={() => setMode("mcp-http")}
              disabled={busy}
            >
              MCP HTTP (/mcp)
            </button>
          </div>

          <span className={`pill ${gatewayUp ? "ok" : ""}`}>
            <ShieldCheck size={14} />
            {gatewayUp === null
              ? "Checking Gateway"
              : gatewayUp
                ? "Gateway :80 Online"
                : "Gateway :80 Offline"}
          </span>

          <a
            className="pill link"
            href="http://localhost:80/GV"
            target="_blank"
            rel="noreferrer"
          >
            Vision (/GV)
            <ExternalLink size={13} />
          </a>
        </div>
      </header>

      <main className="workspace-grid">
        <section className="panel" aria-label="TripRescue Chat">
          <div className="panel-header">
            <h2 className="panel-title">Disruption Recovery Desk</h2>
            <span className="panel-caption">
              Transport: {mode === "graft-ws" ? "Graftcode SDK (ws://localhost/ws)" : "Streamable MCP (POST /mcp)"}
            </span>
          </div>

          <div className="prompt-strip">
            {SAMPLE_PROMPTS.map((sample) => (
              <button
                key={sample}
                type="button"
                className="prompt-chip"
                onClick={() => void handlePrompt(sample)}
                disabled={busy}
              >
                {sample}
              </button>
            ))}
          </div>

          <div className="messages">
            {messages.map((msg) => (
              <div key={msg.id} className={`msg ${msg.role}`}>
                <div className={`msg-bubble ${msg.isError ? "error" : ""}`}>
                  {msg.text}
                </div>

                {msg.recovery && (
                  <div className="recovery-card">
                    <div className="recovery-banner">
                      <span>
                        All 4 recovery steps completed (
                        {msg.recovery.transportMode === "graft-ws"
                          ? "Graft WS"
                          : "MCP HTTP"}
                        )
                      </span>
                      <span className="mono">
                        PNR {msg.recovery.alternateFlight?.new_pnr || msg.recovery.flightStatus.pnr}
                      </span>
                    </div>

                    <div className="recovery-rows">
                      <div className="recovery-cell">
                        <div className="cell-title">
                          <Plane size={13} />
                          Disrupted Flight
                        </div>
                        <div className="cell-main">
                          {msg.recovery.flightStatus.airline}{" "}
                          <span className="mono">
                            {msg.recovery.flightStatus.flight_number}
                          </span>{" "}
                          <span className="badge-alert">
                            {msg.recovery.flightStatus.status}
                          </span>
                        </div>
                        <div className="cell-sub">
                          {msg.recovery.flightStatus.origin_city} (
                          {msg.recovery.flightStatus.origin_code}) to{" "}
                          {msg.recovery.flightStatus.destination_city} (
                          {msg.recovery.flightStatus.destination_code})
                        </div>
                      </div>

                      {msg.recovery.alternateFlight && (
                        <div className="recovery-cell">
                          <div className="cell-title">
                            <CheckCircle2 size={13} />
                            Rebooked Alternate
                          </div>
                          <div className="cell-main">
                            {msg.recovery.alternateFlight.booked_airline}{" "}
                            <span className="mono">
                              {msg.recovery.alternateFlight.booked_flight_number}
                            </span>{" "}
                            <span className="badge-ok">Confirmed</span>
                          </div>
                          <div className="cell-sub">
                            Dep{" "}
                            <span className="mono">
                              {formatTimeShort(
                                msg.recovery.alternateFlight.departure_time
                              )}
                            </span>{" "}
                            · Seat {msg.recovery.alternateFlight.seat_number} ·
                            Diff INR{" "}
                            {msg.recovery.alternateFlight.fare_difference_inr}
                          </div>
                        </div>
                      )}

                      {msg.recovery.hotelCheckin && (
                        <div className="recovery-cell">
                          <div className="cell-title">
                            <Building2 size={13} />
                            Hotel Late Check-in
                          </div>
                          <div className="cell-main">
                            {msg.recovery.hotelCheckin.hotel_name}
                          </div>
                          <div className="cell-sub">
                            Shifted to{" "}
                            <span className="mono">
                              {formatTimeShort(
                                msg.recovery.hotelCheckin.updated_checkin
                              )}
                            </span>{" "}
                            · Ref{" "}
                            <span className="mono">
                              {msg.recovery.hotelCheckin.confirmation_code}
                            </span>{" "}
                            (Fee waived)
                          </div>
                        </div>
                      )}

                      {msg.recovery.delayClaim && (
                        <div className="recovery-cell">
                          <div className="cell-title">
                            <ReceiptIndianRupee size={13} />
                            Compensation Claim
                          </div>
                          <div className="cell-main">
                            <span className="mono">
                              {msg.recovery.delayClaim.claim_id}
                            </span>{" "}
                            · INR {msg.recovery.delayClaim.eligible_amount_inr}
                          </div>
                          <div className="cell-sub">
                            {msg.recovery.delayClaim.claim_type} ·{" "}
                            {msg.recovery.delayClaim.estimated_settlement}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>

          <form className="composer" onSubmit={onSubmit}>
            <input
              type="text"
              className="composer-input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="e.g. Meri Delhi se Bangalore wali flight cancel ho gayi, sab manage kar do"
              disabled={busy}
            />
            <button type="submit" className="send-btn" disabled={busy || !input.trim()}>
              <Send size={15} />
              {busy ? "Chaining..." : "Rescue Trip"}
            </button>
          </form>
        </section>

        <aside className="panel" aria-label="Backend Execution Chain">
          <div className="panel-header">
            <h2 className="panel-title">Live 4-Method Chain</h2>
            <span className="panel-caption mono">TripRescueService</span>
          </div>

          <div className="trace-list">
            {trace.map((step, idx) => (
              <div key={step.id} className={`trace-step ${step.status}`}>
                <div className="trace-top">
                  <div className="trace-name">
                    <span className="step-num">{idx + 1}</span>
                    <span className="mono">{step.methodName}()</span>
                  </div>
                  <span className="trace-status">
                    {step.status === "pending" && "Pending"}
                    {step.status === "running" && "Executing..."}
                    {step.status === "done" && `Done (${step.durationMs ?? 0} ms)`}
                    {step.status === "error" && "Failed"}
                  </span>
                </div>

                <div className="trace-detail mono">
                  <div>args: {step.argsPreview}</div>
                  {step.result !== undefined && (
                    <div style={{ marginTop: 6 }}>
                      out:{" "}
                      {typeof step.result === "object" &&
                      step.result !== null &&
                      "summary" in step.result
                        ? String((step.result as { summary: unknown }).summary)
                        : JSON.stringify(step.result)}
                    </div>
                  )}
                  {step.error && (
                    <div style={{ marginTop: 6 }}>error: {step.error}</div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </aside>
      </main>
    </div>
  );
}
