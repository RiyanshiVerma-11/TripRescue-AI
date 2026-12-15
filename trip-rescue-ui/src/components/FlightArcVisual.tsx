import { AnimatePresence, motion } from "framer-motion";
import { Plane } from "lucide-react";

export interface RoutePreview {
  id: string;
  originCode: string;
  originCity: string;
  destCode: string;
  destCity: string;
  flightNumber: string;
  airline: string;
  statusLabel: string;
  isCancelled: boolean;
  rebookFlight: string;
  rebookTime: string;
  hotelName: string;
  hotelShift: string;
  claimAmount: string;
  prompt: string;
}

export const ROUTE_PREVIEWS: RoutePreview[] = [
  {
    id: "del-blr",
    originCode: "DEL",
    originCity: "New Delhi",
    destCode: "BLR",
    destCity: "Bengaluru",
    flightNumber: "AI-505",
    airline: "Air India",
    statusLabel: "CANCELLED",
    isCancelled: true,
    rebookFlight: "AI-807 · 20:45",
    rebookTime: "Seat 12A · INR 0 diff",
    hotelName: "The Chancery Pavilion",
    hotelShift: "Check-in -> 00:15 (Fee waived)",
    claimAmount: "INR 7,500 DGCA claim",
    prompt: "Meri Delhi se Bangalore wali flight cancel ho gayi, sab manage kar do",
  },
  {
    id: "bom-goi",
    originCode: "BOM",
    originCity: "Mumbai",
    destCode: "GOI",
    destCity: "Goa",
    flightNumber: "6E-419",
    airline: "IndiGo",
    statusLabel: "DELAYED 210m",
    isCancelled: false,
    rebookFlight: "AI-663 · 18:10",
    rebookTime: "Seat 12A · Protected waiver",
    hotelName: "Taj Resort & Convention",
    hotelShift: "Check-in -> 20:10 (Fee waived)",
    claimAmount: "INR 4,000 delay claim",
    prompt: "Mumbai se Goa wali flight delay ho gayi, hotel aur claim manage karo",
  },
  {
    id: "hyd-ccu",
    originCode: "HYD",
    originCity: "Hyderabad",
    destCode: "CCU",
    destCity: "Kolkata",
    flightNumber: "UK-877",
    airline: "Air India Express",
    statusLabel: "CANCELLED",
    isCancelled: true,
    rebookFlight: "6E-609 · 21:20",
    rebookTime: "Seat 12A · INR 0 diff",
    hotelName: "ITC Royal Bengal",
    hotelShift: "Check-in -> 00:10 (Fee waived)",
    claimAmount: "INR 7,500 DGCA claim",
    prompt: "Hyderabad se Kolkata flight cancel — rebook + hotel + claim",
  },
];

interface FlightArcVisualProps {
  activeRoute: RoutePreview;
  onSelectRoute: (route: RoutePreview) => void;
  onRescueRoute: (route: RoutePreview) => void;
  busy: boolean;
}

/**
 * Open-canvas animated flight trajectory & live disruption telemetry.
 * Avoids card boxes completely; renders directly over hairline dividers.
 */
export function FlightArcVisual({
  activeRoute,
  onSelectRoute,
  onRescueRoute,
  busy,
}: FlightArcVisualProps) {
  return (
    <div className="arc-stage">
      <div className="arc-route-tabs" role="tablist" aria-label="Sample disrupted routes">
        {ROUTE_PREVIEWS.map((route) => {
          const isActive = route.id === activeRoute.id;
          return (
            <button
              key={route.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={`arc-tab ${isActive ? "active" : ""}`}
              onClick={() => onSelectRoute(route)}
            >
              <span className="mono">{route.originCode} → {route.destCode}</span>
              <span className="arc-tab-flight">{route.flightNumber}</span>
              {isActive && (
                <motion.span
                  layoutId="arc-tab-underline"
                  className="arc-tab-underline"
                  transition={{ type: "spring", stiffness: 420, damping: 32 }}
                />
              )}
            </button>
          );
        })}
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={activeRoute.id}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10 }}
          transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          className="arc-canvas"
        >
          <div className="arc-airports">
            <div>
              <div className="airport-code mono">{activeRoute.originCode}</div>
              <div className="airport-city">{activeRoute.originCity}</div>
            </div>

            <div className="arc-status-pill">
              <span
                className={`status-dot ${activeRoute.isCancelled ? "alert" : "warn"}`}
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
            <svg viewBox="0 0 460 118" fill="none" className="arc-svg">
              <defs>
                <linearGradient id="flightArcGrad" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#c2410c" />
                  <stop offset="48%" stopColor="#1a56db" />
                  <stop offset="100%" stopColor="#0b7a5c" />
                </linearGradient>
              </defs>

              <path
                d="M 24 92 Q 230 8 436 92"
                stroke="#dce3ec"
                strokeWidth="2"
                strokeDasharray="5 6"
              />

              <motion.path
                d="M 24 92 Q 230 8 436 92"
                stroke="url(#flightArcGrad)"
                strokeWidth="3"
                strokeLinecap="round"
                initial={{ pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
              />

              <circle cx="24" cy="92" r="5" fill="#c2410c" />
              <circle cx="436" cy="92" r="5" fill="#0b7a5c" />
            </svg>

            <motion.div
              className="arc-plane-badge"
              initial={{ left: "6%", top: "70%", opacity: 0 }}
              animate={{ left: "49%", top: "18%", opacity: 1 }}
              transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
            >
              <Plane size={15} />
            </motion.div>
          </div>

          <div className="arc-telemetry-grid">
            <div className="telemetry-item">
              <span className="telemetry-k">Auto-rebooked flight</span>
              <span className="telemetry-v mono">{activeRoute.rebookFlight}</span>
              <span className="telemetry-sub">{activeRoute.rebookTime}</span>
            </div>
            <div className="telemetry-item">
              <span className="telemetry-k">Hotel late check-in</span>
              <span className="telemetry-v">{activeRoute.hotelName}</span>
              <span className="telemetry-sub">{activeRoute.hotelShift}</span>
            </div>
            <div className="telemetry-item">
              <span className="telemetry-k">Compensation claim</span>
              <span className="telemetry-v mono">{activeRoute.claimAmount}</span>
              <span className="telemetry-sub">DGCA automated filing</span>
            </div>
          </div>

          <div className="arc-action-row">
            <button
              type="button"
              className="ghost-action-btn"
              disabled={busy}
              onClick={() => onRescueRoute(activeRoute)}
            >
              Run live 4-step chain for {activeRoute.flightNumber} →
            </button>
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
