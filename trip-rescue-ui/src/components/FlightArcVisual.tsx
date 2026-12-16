import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowUpRight,
  Building2,
  Check,
  CheckCircle2,
  Play,
  Plane,
  ReceiptIndianRupee,
} from "lucide-react";
import { ROUTE_PREVIEWS, RoutePreview } from "../data/routes";

interface FlightArcVisualProps {
  activeRoute: RoutePreview;
  onSelectRoute: (route: RoutePreview) => void;
  onLaunchScenario: (route: RoutePreview) => void;
}

const SIMULATION_LABELS = [
  "Checking disruption & linked hotel",
  "Locking protected seat 12A",
  "Shifting hotel check-in (+45m)",
  "Submitting DGCA priority claim",
];

/**
 * Interactive frosted-glass aviation boarding pass & alternate-flight simulator.
 * Allows visitors to toggle corridors, compare alternate flight arrival times,
 * and preview the 4-step recovery animation directly over the sky hero.
 */
export function FlightArcVisual({
  activeRoute,
  onSelectRoute,
  onLaunchScenario,
}: FlightArcVisualProps) {
  const [selectedOptionIndex, setSelectedOptionIndex] = useState(0);
  const [simStep, setSimStep] = useState<number>(4);
  const [simRunning, setSimRunning] = useState(false);

  useEffect(() => {
    setSelectedOptionIndex(0);
    setSimRunning(false);
    setSimStep(4);
  }, [activeRoute.id]);

  useEffect(() => {
    if (!simRunning) return;
    if (simStep >= 4) {
      setSimRunning(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setSimStep((prev) => prev + 1);
    }, 460);
    return () => window.clearTimeout(timer);
  }, [simRunning, simStep]);

  function startPreviewSimulation() {
    setSimStep(0);
    setSimRunning(true);
  }

  const chosenAlt =
    activeRoute.alternateOptions[selectedOptionIndex] ??
    activeRoute.alternateOptions[0];

  return (
    <div className="boarding-card glass-boarding-card" aria-label="Interactive disruption recovery simulator">
      <div className="boarding-top-bar">
        <div className="boarding-tabs" role="tablist" aria-label="Sample disrupted corridors">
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
        <span className="boarding-pnr mono">PNR {activeRoute.pnr}</span>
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

            <div className={`disruption-badge ${activeRoute.isCancelled ? "cancelled" : "delayed"}`}>
              <span className={`status-dot ${activeRoute.isCancelled ? "alert" : "warn"}`} />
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
            <div className="alt-picker-pills" role="group" aria-label="Select alternate flight option">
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
          <div className="sim-progress-strip" aria-label="Recovery steps status">
            {SIMULATION_LABELS.map((label, idx) => {
              const done = simStep > idx;
              const active = simRunning && simStep === idx;
              return (
                <div
                  key={label}
                  className={`sim-step-chip ${done ? "done" : active ? "active" : ""}`}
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

          <div className="boarding-perforation" aria-hidden="true">
            <span className="notch notch-left" />
            <span className="perforation-line" />
            <span className="notch notch-right" />
          </div>

          <div className="boarding-outcomes">
            <div className="boarding-outcome">
              <div className="outcome-k">
                <CheckCircle2 size={14} />
                Selected rebooking
              </div>
              <div className="outcome-v mono">
                {chosenAlt.flightNumber} · {chosenAlt.departure}
              </div>
              <div className="outcome-s">
                Arrives {chosenAlt.arrival} · {chosenAlt.fareDiffLabel}
              </div>
            </div>

            <div className="boarding-outcome">
              <div className="outcome-k">
                <Building2 size={14} />
                Synced hotel check-in
              </div>
              <div className="outcome-v">{activeRoute.hotelName.split(",")[0]}</div>
              <div className="outcome-s">
                Shifted to {chosenAlt.hotelCheckinTime} (Fee waived)
              </div>
            </div>

            <div className="boarding-outcome">
              <div className="outcome-k">
                <ReceiptIndianRupee size={14} />
                DGCA filing
              </div>
              <div className="outcome-v mono">{activeRoute.claimAmount}</div>
              <div className="outcome-s">{activeRoute.claimId} · Priority</div>
            </div>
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
