import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  Check,
  Code2,
  Copy,
  ExternalLink,
  Layers,
  Loader2,
  Play,
  RefreshCw,
  Terminal,
  X,
} from "lucide-react";
import {
  callMcpTool,
  checkGatewayHealth,
  discoverMcpTools,
  fetchLiveNpmCommand,
  fetchLiveUgmSummary,
  GRAFT_MCP_URL,
  GRAFT_VISION_URL,
  GRAFT_WS_URL,
  LiveUgmSummary,
  McpToolDefinition,
  TraceStep,
  TransportMode,
} from "../graft/client";

interface ArchitectureModalProps {
  isOpen: boolean;
  onClose: () => void;
  gatewayUp: boolean | null;
  trace: TraceStep[];
  activeMode: TransportMode;
}

export function ArchitectureModal({
  isOpen,
  onClose,
  gatewayUp,
  trace,
  activeMode,
}: ArchitectureModalProps) {
  const [loading, setLoading] = useState(false);
  const [liveHealthy, setLiveHealthy] = useState<boolean | null>(gatewayUp);
  const [npmCommand, setNpmCommand] = useState<string>("");
  const [ugm, setUgm] = useState<LiveUgmSummary | null>(null);
  const [mcpTools, setMcpTools] = useState<McpToolDefinition[]>([]);
  const [inspectError, setInspectError] = useState<string | null>(null);

  const [probeQuery, setProbeQuery] = useState("AI-505");
  const [probing, setProbing] = useState(false);
  const [probeResult, setProbeResult] = useState<{
    durationMs: number;
    payload: unknown;
  } | null>(null);
  const [probeError, setProbeError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const cursorConfigJson = JSON.stringify(
    {
      mcpServers: {
        "trip-rescue-service": {
          url: GRAFT_MCP_URL,
        },
      },
    },
    null,
    2
  );

  const claudeDesktopConfigJson = JSON.stringify(
    {
      mcpServers: {
        "trip-rescue-service": {
          command: "npx",
          args: ["-y", "mcp-remote", GRAFT_MCP_URL],
        },
      },
    },
    null,
    2
  );

  const loadLiveMetadata = useCallback(async () => {
    setLoading(true);
    setInspectError(null);

    const [healthyRes, npmRes, ugmRes, mcpRes] = await Promise.allSettled([
      checkGatewayHealth(),
      fetchLiveNpmCommand(),
      fetchLiveUgmSummary(),
      discoverMcpTools(),
    ]);

    if (healthyRes.status === "fulfilled") {
      setLiveHealthy(healthyRes.value);
    } else {
      setLiveHealthy(false);
    }

    if (npmRes.status === "fulfilled") {
      setNpmCommand(npmRes.value);
    }
    if (ugmRes.status === "fulfilled") {
      setUgm(ugmRes.value);
    }
    if (mcpRes.status === "fulfilled") {
      setMcpTools(mcpRes.value);
    }

    if (
      npmRes.status === "rejected" &&
      ugmRes.status === "rejected" &&
      mcpRes.status === "rejected"
    ) {
      setInspectError(
        "Could not query live backend inspection routes (/npm, /libraries, /mcp). Check that the gateway is running."
      );
    }

    setLoading(false);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    void loadLiveMetadata();
  }, [isOpen, loadLiveMetadata]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onClose]);

  async function copySnippet(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((curr) => (curr === key ? null : curr));
      }, 1800);
    } catch {
      // Clipboard blocked in restricted browser context.
    }
  }

  async function runLiveMcpProbe() {
    if (probing) return;
    const q = probeQuery.trim() || "AI-505";
    setProbing(true);
    setProbeError(null);
    const start = performance.now();
    try {
      const payload = await callMcpTool("check_flight_status", {
        flight_query: q,
      });
      setProbeResult({
        durationMs: Math.round(performance.now() - start),
        payload,
      });
    } catch (err) {
      setProbeError(err instanceof Error ? err.message : String(err));
    } finally {
      setProbing(false);
    }
  }

  if (!isOpen) return null;

  const doneSteps = trace.filter((s) => s.status === "done");

  return (
    <div
      className="arch-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="arch-modal-title"
      onClick={onClose}
    >
      <div className="arch-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="arch-modal-head">
          <div className="arch-head-left">
            <div className="arch-kicker mono">
              <Layers size={13} />
              <span>Same Service · 3 Live Clients</span>
            </div>
            <h2 id="arch-modal-title" className="arch-title">
              Live Graftcode &amp; MCP Service Architecture
            </h2>
            <p className="arch-subtitle">
              One stateless Python facade (<code>TripRescueService</code>) compiled and exposed automatically over WebSocket RPC, Streamable HTTP MCP, and desktop IDE clients—zero REST controllers.
            </p>
          </div>

          <div className="arch-head-actions">
            <button
              type="button"
              className="arch-refresh-btn"
              onClick={() => void loadLiveMetadata()}
              disabled={loading}
              title="Re-fetch /status, /npm, /libraries, and /mcp"
            >
              <RefreshCw size={13} className={loading ? "spin" : ""} />
              <span>Refresh</span>
            </button>
            <a
              href={GRAFT_VISION_URL}
              target="_blank"
              rel="noreferrer"
              className="arch-vision-btn"
            >
              <span>Open Vision (/GV)</span>
              <ExternalLink size={13} />
            </a>
            <button
              type="button"
              className="icon-close-btn"
              onClick={onClose}
              aria-label="Close architecture modal"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="arch-status-strip">
          <span className="arch-status-item">
            <span
              className={`status-dot ${
                liveHealthy === true
                  ? "online"
                  : liveHealthy === false
                    ? "alert"
                    : "warn"
              }`}
            />
            <span>
              Gateway:{" "}
              <strong>
                {liveHealthy === true
                  ? "Online"
                  : liveHealthy === false
                    ? "Offline"
                    : "Checking"}
              </strong>
            </span>
          </span>
          {ugm && (
            <>
              <span className="arch-status-sep">·</span>
              <span className="mono arch-status-item">
                {ugm.moduleName} v{ugm.version} ({ugm.runtime})
              </span>
              <span className="arch-status-sep">·</span>
              <span className="mono arch-status-item">
                {ugm.methods.length} UGM methods
              </span>
            </>
          )}
          <span className="arch-status-sep">·</span>
          <span className="mono arch-status-item">
            {mcpTools.length} MCP tools live
          </span>
        </div>

        {inspectError && (
          <div className="option-inline-error" role="alert">
            {inspectError}
          </div>
        )}

        <div className="arch-clients-grid">
          {/* Client 1: React Browser over Graft WS */}
          <div className="arch-client-card">
            <div className="arch-client-top">
              <span className="arch-client-tag mono">CLIENT 01 · WEB APP</span>
              <span className="arch-transport-badge mono">
                {activeMode === "graft-ws" ? "Active Transport" : "Graft WS"}
              </span>
            </div>
            <h3>React WebSocket Client</h3>
            <p className="arch-client-desc">
              Calls generated typed methods directly over{" "}
              <code className="mono">{GRAFT_WS_URL}</code>.
            </p>

            <div className="arch-code-block">
              <div className="arch-code-head">
                <span className="mono">GET /npm (Live Install Command)</span>
                {npmCommand && (
                  <button
                    type="button"
                    className="arch-copy-btn"
                    onClick={() => void copySnippet("npm", npmCommand)}
                  >
                    {copiedKey === "npm" ? <Check size={12} /> : <Copy size={12} />}
                    <span>{copiedKey === "npm" ? "Copied" : "Copy"}</span>
                  </button>
                )}
              </div>
              <pre className="mono arch-pre">
                {npmCommand || (loading ? "Fetching from /npm..." : "Unavailable while gateway is offline")}
              </pre>
            </div>

            <div className="arch-session-trace">
              <div className="arch-mini-label">
                <Activity size={12} />
                <span>Recorded Calls This Session</span>
              </div>
              {doneSteps.length === 0 ? (
                <p className="arch-muted-note">
                  Run any query in the Recovery Desk to record live per-method round-trip timings here.
                </p>
              ) : (
                <div className="arch-timing-list mono">
                  {doneSteps.map((s) => (
                    <div key={s.id} className="arch-timing-row">
                      <span>{s.methodName}()</span>
                      <span>{s.durationMs ?? 0}ms</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Client 2: Streamable HTTP MCP */}
          <div className="arch-client-card">
            <div className="arch-client-top">
              <span className="arch-client-tag mono">CLIENT 02 · HTTP MCP</span>
              <span className="arch-transport-badge mono">
                {activeMode === "mcp-http" ? "Active Transport" : "POST /mcp"}
              </span>
            </div>
            <h3>Streamable HTTP MCP</h3>
            <p className="arch-client-desc">
              Discovers schemas dynamically via <code>tools/list</code> and executes tools over{" "}
              <code className="mono">{GRAFT_MCP_URL}</code>.
            </p>

            <div className="arch-probe-box">
              <div className="arch-mini-label">
                <Terminal size={12} />
                <span>Run Live /mcp Call (check_flight_status)</span>
              </div>
              <div className="arch-probe-row">
                <input
                  type="text"
                  className="arch-probe-input mono"
                  value={probeQuery}
                  onChange={(e) => setProbeQuery(e.target.value)}
                  placeholder="AI-505 or DEL to BLR"
                  aria-label="Flight query for live MCP test"
                />
                <button
                  type="button"
                  className="arch-probe-btn"
                  disabled={probing}
                  onClick={() => void runLiveMcpProbe()}
                >
                  {probing ? (
                    <Loader2 size={13} className="spin" />
                  ) : (
                    <Play size={13} />
                  )}
                  <span>{probing ? "Calling..." : "Test /mcp"}</span>
                </button>
              </div>
              {probeError && (
                <div className="option-inline-error">{probeError}</div>
              )}
              {probeResult && (
                <div className="arch-probe-output">
                  <div className="arch-probe-meta mono">
                    <span>200 OK · tools/call</span>
                    <span>{probeResult.durationMs}ms</span>
                  </div>
                  <pre className="mono arch-pre arch-pre-scroll">
                    {JSON.stringify(probeResult.payload, null, 2)}
                  </pre>
                </div>
              )}
            </div>
          </div>

          {/* Client 3: Cursor & Claude Desktop */}
          <div className="arch-client-card">
            <div className="arch-client-top">
              <span className="arch-client-tag mono">CLIENT 03 · IDE / DESKTOP</span>
              <span className="arch-transport-badge mono">Cursor · Claude</span>
            </div>
            <h3>Cursor &amp; Claude Desktop</h3>
            <p className="arch-client-desc">
              Connect external AI assistants to the exact same running{" "}
              <code>TripRescueService</code> tools with zero extra backend code.
            </p>

            <div className="arch-code-block">
              <div className="arch-code-head">
                <span className="mono">.cursor/mcp.json</span>
                <button
                  type="button"
                  className="arch-copy-btn"
                  onClick={() => void copySnippet("cursor", cursorConfigJson)}
                >
                  {copiedKey === "cursor" ? <Check size={12} /> : <Copy size={12} />}
                  <span>{copiedKey === "cursor" ? "Copied" : "Copy"}</span>
                </button>
              </div>
              <pre className="mono arch-pre">{cursorConfigJson}</pre>
            </div>

            <div className="arch-code-block">
              <div className="arch-code-head">
                <span className="mono">claude_desktop_config.json</span>
                <button
                  type="button"
                  className="arch-copy-btn"
                  onClick={() =>
                    void copySnippet("claude", claudeDesktopConfigJson)
                  }
                >
                  {copiedKey === "claude" ? <Check size={12} /> : <Copy size={12} />}
                  <span>{copiedKey === "claude" ? "Copied" : "Copy"}</span>
                </button>
              </div>
              <pre className="mono arch-pre">{claudeDesktopConfigJson}</pre>
            </div>
          </div>
        </div>

        {/* Live Contract Methods from /libraries */}
        <div className="arch-ugm-section">
          <div className="arch-ugm-head">
            <Code2 size={14} />
            <span>
              Live Contract Methods (<code>GET /libraries</code>)
            </span>
          </div>
          {ugm && ugm.methods.length > 0 ? (
            <div className="arch-method-pills">
              {ugm.methods.map((m) => (
                <div key={m.name} className="arch-method-pill mono">
                  <span className="arch-method-name">{m.name}</span>
                  <span className="arch-method-params">
                    ({m.params.join(", ")})
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="arch-muted-note">
              {loading
                ? "Inspecting live Python methods from /libraries..."
                : "Start the backend gateway to inspect live UGM method signatures."}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
