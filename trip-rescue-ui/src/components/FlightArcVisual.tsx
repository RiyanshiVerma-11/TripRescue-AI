import { AnimatePresence, motion } from "framer-motion";
import { ArrowUpRight, Building2, CheckCircle2, Plane, ReceiptIndianRupee } from "lucide-react";
import { ROUTE_PREVIEWS, RoutePreview } from "../data/routes";

interface FlightArcVisualProps {
  activeRoute: RoutePreview;
  onSelectRoute: (route: RoutePreview) => void;
  onLaunchScenario: (route: RoutePreview) => void;
}

/**
 * Interactive aviation boarding-pass & route recovery preview for the Landing Hero.
 * Lets visitors toggle live Indian flight disruption cases and jump straight into the Recovery Desk.
 */
export function FlightArcVisual({
  activeRoute,
  onSelectRoute,
  onLaunchScenario,
}: FlightArcVisualProps) {
  return (
    <div className="boarding-card" aria-label="Interactive disruption preview">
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
            <svg viewBox="0 0 460 112" fill="none" className="arc-svg">
              <defs>
                <linearGradient id="landingFlightArc" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#be123c" />
                  <stop offset="50%" stopColor="#1d4ed8" />
                  <stop offset="100%" stopColor="#047857" />
                </linearGradient>
              </defs>
              <path
                d="M 24 88 Q 230 8 436 88"
                stroke="#dce3ec"
                strokeWidth="2"
                strokeDasharray="5 6"
              />
              <motion.path
                d="M 24 88 Q 230 8 436 88"
                stroke="url(#landingFlightArc)"
                strokeWidth="3"
                strokeLinecap="round"
                initial={{ pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ duration: 0.85, ease: [0.22, 1, 0.36, 1] }}
              />
              <circle cx="24" cy="88" r="5" fill="#be123c" />
              <circle cx="436" cy="88" r="5" fill="#047857" />
            </svg>

            <motion.div
              className="arc-plane-badge"
              initial={{ left: "7%", top: "72%", opacity: 0 }}
              animate={{ left: "50%", top: "19%", opacity: 1 }}
              transition={{ duration: 0.85, ease: [0.22, 1, 0.36, 1] }}
            >
              <Plane size={15} />
            </motion.div>
          </div>

          <div className="boarding-reason">
            <span className="reason-label">Disruption cause</span>
            <span className="reason-text">{activeRoute.disruptionReason}</span>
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
                Protected rebooking
              </div>
              <div className="outcome-v mono">{activeRoute.rebookFlight}</div>
              <div className="outcome-s">{activeRoute.rebookTime}</div>
            </div>

            <div className="boarding-outcome">
              <div className="outcome-k">
                <Building2 size={14} />
                Hotel late check-in
              </div>
              <div className="outcome-v">{activeRoute.hotelName.split(",")[0]}</div>
              <div className="outcome-s">{activeRoute.hotelShift}</div>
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
              <span>Rescue {activeRoute.flightNumber} live in Recovery Desk</span>
              <ArrowUpRight size={15} />
            </button>
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
