import { FormEvent, useState } from "react";
import { motion } from "framer-motion";
import {
  ArrowRight,
  ArrowUpRight,
  Building2,
  Calculator,
  Check,
  ChevronDown,
  Clock,
  Plane,
  ReceiptIndianRupee,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { FlightArcVisual } from "../components/FlightArcVisual";
import { GRAFT_VISION_URL } from "../graft/client";
import {
  COMPARISON_ROWS,
  COVERAGE_HIGHLIGHTS,
  CUSTOM_CITY_OPTIONS,
  LANDING_FAQS,
  ORCHESTRATION_STEPS,
  ROUTE_PREVIEWS,
  RoutePreview,
} from "../data/routes";

interface LandingPageProps {
  gatewayUp: boolean | null;
  onOpenApp: (initialPrompt?: string) => void;
}

type CalcDisruption = "cancelled" | "delayed_2h" | "delayed_3h";
type CalcBlockTime = "short" | "medium" | "long";

export function LandingPage({ gatewayUp, onOpenApp }: LandingPageProps) {
  const [heroInput, setHeroInput] = useState("");
  const [activeRoute, setActiveRoute] = useState<RoutePreview>(ROUTE_PREVIEWS[0]);
  const [customOrigin, setCustomOrigin] = useState("MAA");
  const [customDest, setCustomDest] = useState("PNQ");
  const [customStatus, setCustomStatus] = useState<"cancelled" | "delayed">("delayed");

  // Interactive DGCA Calculator state
  const [calcDisruption, setCalcDisruption] = useState<CalcDisruption>("cancelled");
  const [calcBlockTime, setCalcBlockTime] = useState<CalcBlockTime>("long");
  const [calcFareInr, setCalcFareInr] = useState<number>(6850);
  const [calcHotelProtected, setCalcHotelProtected] = useState<boolean>(true);

  const [workbenchRoute, setWorkbenchRoute] = useState<RoutePreview>(ROUTE_PREVIEWS[0]);
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);

  function handleHeroSubmit(e: FormEvent) {
    e.preventDefault();
    const query = heroInput.trim() || activeRoute.prompt;
    onOpenApp(query);
  }

  function launchCustomCorridor() {
    const orig = CUSTOM_CITY_OPTIONS.find((c) => c.code === customOrigin)?.city ?? customOrigin;
    const dest = CUSTOM_CITY_OPTIONS.find((c) => c.code === customDest)?.city ?? customDest;
    const statusText = customStatus === "cancelled" ? "cancel ho gayi" : "3 hours delay ho gayi";
    onOpenApp(`My ${orig} to ${dest} flight ${statusText}, sab manage kar do`);
  }

  // Compute live DGCA estimate from user controls
  const baseCap =
    calcBlockTime === "short" ? 5000 : calcBlockTime === "medium" ? 7500 : 10000;
  const estimatedCompensation =
    calcDisruption === "cancelled"
      ? Math.min(baseCap, Math.max(5000, Math.round(calcFareInr * 1.1)))
      : calcDisruption === "delayed_3h"
        ? 4000
        : 0;
  const mealVoucher = calcDisruption === "delayed_2h" ? 500 : 500;
  const hotelSavedEstimate = calcHotelProtected ? 2200 : 0;
  const totalBenefit = estimatedCompensation + mealVoucher + hotelSavedEstimate;

  return (
    <div className="landing-root">
      {/* Full-Bleed Blurred Sky Stage (Header + Splash Hero) */}
      <div className="sky-hero-stage" id="top">
        <div className="sky-backdrop-layer" aria-hidden="true">
          <img
            src="/images/flight-sky-hero.jpg"
            alt=""
            className="sky-backdrop-img"
          />
          <div className="sky-backdrop-scrim" />
        </div>

        <header className="landing-header glass-header">
          <div className="landing-header-inner">
            <a href="#top" className="brand-lockup">
              <span className="brand-mark" aria-hidden="true">
                <Plane size={17} />
              </span>
              <span className="brand-text-group">
                <span className="brand-title">TripRescue AI</span>
                <span className="brand-subtitle">Flight Disruption Concierge</span>
              </span>
            </a>

            <nav className="landing-nav" aria-label="Landing navigation">
              <a href="#calculator" className="landing-nav-link">
                DGCA Calculator
              </a>
              <a href="#scenarios" className="landing-nav-link">
                Live Scenarios
              </a>
              <a href="#how-it-works" className="landing-nav-link">
                How It Works
              </a>
              <a href="#coverage" className="landing-nav-link">
                Coverage &amp; FAQ
              </a>
            </nav>

            <div className="landing-header-actions">
              <span
                className="gateway-pill"
                title="Status of the live Python Graftcode backend"
              >
                <span className={`status-dot ${gatewayUp ? "online" : ""}`} />
                <span>
                  {gatewayUp === null
                    ? "Checking engine"
                    : gatewayUp
                      ? "Engine Online"
                      : "Preview Mode"}
                </span>
              </span>

              <button
                type="button"
                className="primary-cta-btn sky-cta-btn"
                onClick={() => onOpenApp()}
              >
                <span>Open Recovery Desk</span>
                <ArrowUpRight size={15} />
              </button>
            </div>
          </div>
        </header>

        <section className="landing-hero">
          <div className="landing-hero-copy">
            <motion.div
              className="hero-pill-note sky-pill"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35 }}
            >
              <ShieldCheck size={15} />
              <span>Indian flight rebooking, hotel check-in sync, and DGCA claims</span>
            </motion.div>

            <motion.h1
              className="landing-headline sky-headline"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.05 }}
            >
              Flight cancelled at the gate? Rescue your whole trip in one tap.
            </motion.h1>

            <motion.p
              className="landing-lead sky-lead"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.12 }}
            >
              Pick any disrupted corridor or type your flight in Hinglish or English. TripRescue AI finds zero-fare-difference seats, pushes back your hotel check-in with fee waiver, and files your DGCA compensation claim automatically.
            </motion.p>

            {/* Interactive Corridor Builder (product-native, not just a chat box) */}
            <motion.div
              className="corridor-builder-glass"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.18 }}
            >
              <div className="corridor-builder-row">
                <label className="corridor-field">
                  <span>From</span>
                  <select
                    value={customOrigin}
                    onChange={(e) => setCustomOrigin(e.target.value)}
                    aria-label="Origin city"
                  >
                    {CUSTOM_CITY_OPTIONS.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code} · {c.city}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="corridor-field">
                  <span>To</span>
                  <select
                    value={customDest}
                    onChange={(e) => setCustomDest(e.target.value)}
                    aria-label="Destination city"
                  >
                    {CUSTOM_CITY_OPTIONS.filter((c) => c.code !== customOrigin).map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code} · {c.city}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="corridor-status-toggle" role="group" aria-label="Disruption type">
                  <button
                    type="button"
                    className={`toggle-pill-opt ${customStatus === "cancelled" ? "active" : ""}`}
                    onClick={() => setCustomStatus("cancelled")}
                  >
                    Cancelled
                  </button>
                  <button
                    type="button"
                    className={`toggle-pill-opt ${customStatus === "delayed" ? "active" : ""}`}
                    onClick={() => setCustomStatus("delayed")}
                  >
                    Delayed
                  </button>
                </div>

                <button
                  type="button"
                  className="corridor-launch-btn"
                  onClick={launchCustomCorridor}
                >
                  <span>Rescue Route</span>
                  <ArrowRight size={15} />
                </button>
              </div>

              <form className="quick-flight-search" onSubmit={handleHeroSubmit}>
                <input
                  type="text"
                  className="quick-flight-input"
                  value={heroInput}
                  onChange={(e) => setHeroInput(e.target.value)}
                  placeholder="Or type PNR / flight / Hinglish (e.g. DEL882, SG-104, Mumbai se Goa delay)..."
                  aria-label="Enter a disrupted flight, PNR, or Hinglish query"
                />
                <button type="submit" className="quick-flight-submit">
                  Launch in Desk
                </button>
              </form>
            </motion.div>

            <div className="hero-secondary-row">
              <button
                type="button"
                className="sky-primary-action"
                onClick={() => onOpenApp()}
              >
                <span>Open Live Recovery Desk</span>
                <ArrowUpRight size={15} />
              </button>
              <a href="#calculator" className="sky-secondary-link">
                <Calculator size={15} />
                <span>Calculate DGCA Compensation</span>
              </a>
            </div>
          </div>

          <FlightArcVisual
            activeRoute={activeRoute}
            onSelectRoute={setActiveRoute}
            onLaunchScenario={(route) => onOpenApp(route.prompt)}
          />
        </section>
      </div>

      <main>
        {/* Grounded Proof Metrics */}
        <section className="proof-strip" aria-label="Product guarantees">
          <div className="proof-strip-inner">
            <div className="proof-item">
              <div className="proof-value mono">22+ airports</div>
              <div className="proof-desc">Dynamic route, flight number, and PNR resolution</div>
            </div>
            <div className="proof-item">
              <div className="proof-value mono">INR 0</div>
              <div className="proof-desc">Protected waiver fare difference prioritized first</div>
            </div>
            <div className="proof-item">
              <div className="proof-value mono">+45 min</div>
              <div className="proof-desc">Transfer buffer synced dynamically to hotel check-in</div>
            </div>
            <div className="proof-item">
              <div className="proof-value">Voice &amp; Hinglish</div>
              <div className="proof-desc">Speak hands-free at the airport or type naturally</div>
            </div>
          </div>
        </section>

        {/* Interactive DGCA Compensation & Hotel Protection Calculator */}
        <section id="calculator" className="landing-section">
          <div className="section-header-split">
            <div>
              <h2 className="section-title">Interactive DGCA Disruption &amp; Recovery Estimator</h2>
              <p className="section-subtitle">
                Adjust your flight disruption details below to preview your statutory compensation, meal voucher, and hotel check-in savings before launching a rescue.
              </p>
            </div>
            <span className="architecture-badge">
              <SlidersHorizontal size={14} />
              <span>Indian DGCA CAR Guidelines</span>
            </span>
          </div>

          <div className="calculator-grid">
            <div className="calc-controls-panel">
              <div className="calc-group">
                <div className="calc-label">1. What happened to your flight?</div>
                <div className="calc-pills">
                  <button
                    type="button"
                    className={`calc-pill ${calcDisruption === "cancelled" ? "active" : ""}`}
                    onClick={() => setCalcDisruption("cancelled")}
                  >
                    Cancelled (&lt; 24h notice)
                  </button>
                  <button
                    type="button"
                    className={`calc-pill ${calcDisruption === "delayed_3h" ? "active" : ""}`}
                    onClick={() => setCalcDisruption("delayed_3h")}
                  >
                    Delayed 3+ hours
                  </button>
                  <button
                    type="button"
                    className={`calc-pill ${calcDisruption === "delayed_2h" ? "active" : ""}`}
                    onClick={() => setCalcDisruption("delayed_2h")}
                  >
                    Delayed 2–3 hours
                  </button>
                </div>
              </div>

              <div className="calc-group">
                <div className="calc-label">2. Scheduled flight block duration</div>
                <div className="calc-pills">
                  <button
                    type="button"
                    className={`calc-pill ${calcBlockTime === "short" ? "active" : ""}`}
                    onClick={() => setCalcBlockTime("short")}
                  >
                    Up to 1 hour (e.g. BOM–GOI)
                  </button>
                  <button
                    type="button"
                    className={`calc-pill ${calcBlockTime === "medium" ? "active" : ""}`}
                    onClick={() => setCalcBlockTime("medium")}
                  >
                    1 to 2 hours (e.g. HYD–CCU)
                  </button>
                  <button
                    type="button"
                    className={`calc-pill ${calcBlockTime === "long" ? "active" : ""}`}
                    onClick={() => setCalcBlockTime("long")}
                  >
                    Over 2 hours (e.g. DEL–BLR)
                  </button>
                </div>
              </div>

              <div className="calc-group">
                <div className="calc-slider-head">
                  <label htmlFor="fare-slider" className="calc-label">
                    3. Original ticket fare
                  </label>
                  <span className="mono calc-fare-val">INR {calcFareInr.toLocaleString("en-IN")}</span>
                </div>
                <input
                  id="fare-slider"
                  type="range"
                  min={3000}
                  max={18000}
                  step={250}
                  value={calcFareInr}
                  onChange={(e) => setCalcFareInr(Number(e.target.value))}
                  className="calc-range-input"
                />
              </div>

              <label className="calc-checkbox-row">
                <input
                  type="checkbox"
                  checked={calcHotelProtected}
                  onChange={(e) => setCalcHotelProtected(e.target.checked)}
                />
                <span>Include hotel late check-in waiver (avoids typical no-show / late fee)</span>
              </label>
            </div>

            <div className="calc-results-panel">
              <div className="calc-result-kicker">Estimated Recovery Value</div>
              <div className="calc-total-value mono">
                INR {totalBenefit.toLocaleString("en-IN")}
              </div>
              <p className="calc-result-note">
                {calcDisruption === "cancelled"
                  ? "Eligible for protected zero-difference rebooking plus DGCA cancellation compensation and airport meal voucher."
                  : calcDisruption === "delayed_3h"
                    ? "Delays over 3 hours qualify for protected alternate routing, delay claim filing, and hotel check-in shift."
                    : "Delays between 2–3 hours entitle you to complimentary refreshments / meal voucher and proactive hotel notification."}
              </p>

              <div className="calc-breakdown">
                <div className="calc-break-row">
                  <span>DGCA claim estimate</span>
                  <strong className="mono">
                    INR {estimatedCompensation.toLocaleString("en-IN")}
                  </strong>
                </div>
                <div className="calc-break-row">
                  <span>Airport meal / refreshment voucher</span>
                  <strong className="mono">INR {mealVoucher}</strong>
                </div>
                <div className="calc-break-row">
                  <span>Hotel late check-in waiver value</span>
                  <strong className="mono">
                    INR {hotelSavedEstimate.toLocaleString("en-IN")}
                  </strong>
                </div>
                <div className="calc-break-row">
                  <span>Protected rebooking fare difference</span>
                  <strong className="mono signal-ok-text">INR 0</strong>
                </div>
              </div>

              <button
                type="button"
                className="primary-cta-btn full-width-cta"
                onClick={() =>
                  onOpenApp(
                    calcDisruption === "cancelled"
                      ? ROUTE_PREVIEWS[0].prompt
                      : ROUTE_PREVIEWS[1].prompt
                  )
                }
              >
                <span>Run This Scenario Live in Recovery Desk</span>
                <ArrowRight size={15} />
              </button>
            </div>
          </div>
        </section>

        {/* Interactive Blurred Twilight Wing Scenario Workbench */}
        <section id="scenarios" className="workbench-band">
          <div className="workbench-bg-layer" aria-hidden="true">
            <img
              src="/images/wing-clouds-dusk.jpg"
              alt=""
              className="workbench-bg-img"
            />
            <div className="workbench-bg-scrim" />
          </div>

          <div className="workbench-inner">
            <div className="workbench-intro">
              <h2 className="workbench-title">Inspect real travel crises before opening the app</h2>
              <p className="workbench-copy">
                Choose one of our live Indian route scenarios to inspect the exact traveler prompt, conversational response, and synchronized airline, hotel, and DGCA claim records.
              </p>
            </div>

            <div className="workbench-grid">
              <div className="workbench-selector" role="tablist" aria-label="Disruption scenarios">
                {ROUTE_PREVIEWS.map((route) => {
                  const selected = route.id === workbenchRoute.id;
                  return (
                    <button
                      key={route.id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      className={`scenario-tab ${selected ? "active" : ""}`}
                      onClick={() => setWorkbenchRoute(route)}
                    >
                      <div className="scenario-tab-top">
                        <span className="mono scenario-route">
                          {route.originCode} → {route.destCode} · {route.flightNumber}
                        </span>
                        <span
                          className={`scenario-status-tag ${route.isCancelled ? "tag-cancelled" : "tag-delayed"
                            }`}
                        >
                          {route.statusLabel}
                        </span>
                      </div>
                      <div className="scenario-tab-meta">
                        {route.airline} · PNR <span className="mono">{route.pnr}</span> ·{" "}
                        {route.hotelName.split(",")[0]}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="workbench-preview">
                <div className="preview-prompt-block">
                  <div className="preview-label">Traveller message</div>
                  <p className="preview-prompt-text">“{workbenchRoute.prompt}”</p>
                </div>

                <div className="preview-reply-block">
                  <div className="preview-label">TripRescue AI summary</div>
                  <p className="preview-reply-text">{workbenchRoute.assistantPreview}</p>
                </div>

                <div className="preview-artifacts">
                  <div className="artifact-tile">
                    <div className="artifact-label">
                      <Plane size={14} />
                      Confirmed seat
                    </div>
                    <div className="artifact-value mono">
                      {workbenchRoute.rebookFlight}
                    </div>
                    <div className="artifact-meta">
                      PNR {workbenchRoute.rebookPnr} · {workbenchRoute.rebookTime}
                    </div>
                  </div>

                  <div className="artifact-tile">
                    <div className="artifact-label">
                      <Building2 size={14} />
                      Hotel check-in
                    </div>
                    <div className="artifact-value">
                      {workbenchRoute.hotelName.split(",")[0]}
                    </div>
                    <div className="artifact-meta">
                      {workbenchRoute.hotelCode} · {workbenchRoute.hotelShift}
                    </div>
                  </div>

                  <div className="artifact-tile">
                    <div className="artifact-label">
                      <ReceiptIndianRupee size={14} />
                      DGCA claim
                    </div>
                    <div className="artifact-value mono">
                      {workbenchRoute.claimAmount}
                    </div>
                    <div className="artifact-meta">
                      {workbenchRoute.claimId} · 3–5 business days
                    </div>
                  </div>
                </div>

                <div className="preview-cta-row">
                  <button
                    type="button"
                    className="workbench-launch-btn"
                    onClick={() => onOpenApp(workbenchRoute.prompt)}
                  >
                    <span>Run this exact case in Recovery Desk</span>
                    <ArrowRight size={15} />
                  </button>
                  <span className="preview-note">
                    Opens the dedicated desk and executes all live backend calls
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Before vs After Comparison */}
        <section id="why-triprescue" className="landing-section">
          <div className="section-header-split">
            <div>
              <h2 className="section-title">What changes when a flight goes wrong</h2>
              <p className="section-subtitle">
                Every delayed arrival triggers three separate headaches. TripRescue collapses the entire scramble into one coordinated pass.
              </p>
            </div>
            <button
              type="button"
              className="outline-action-btn"
              onClick={() => onOpenApp()}
            >
              Try the Recovery Desk
            </button>
          </div>

          <div className="comparison-table" role="table" aria-label="Before and after comparison">
            <div className="comparison-head" role="row">
              <div role="columnheader">Recovery stage</div>
              <div role="columnheader">Handling it manually</div>
              <div role="columnheader">With TripRescue AI</div>
            </div>

            {COMPARISON_ROWS.map((row) => (
              <div key={row.step} className="comparison-row" role="row">
                <div className="comp-stage" role="cell">
                  {row.step}
                </div>
                <div className="comp-manual" role="cell">
                  <X size={15} className="icon-negative" aria-hidden="true" />
                  <span>{row.without}</span>
                </div>
                <div className="comp-ai" role="cell">
                  <Check size={15} className="icon-positive" aria-hidden="true" />
                  <span>{row.withAi}</span>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Sequential 4-Step Chain */}
        <section id="how-it-works" className="landing-section">
          <div className="section-header-split">
            <div>
              <h2 className="section-title">How one prompt executes four live recovery steps</h2>
              <p className="section-subtitle">
                Under the hood, the Recovery Desk chains typed Python methods on Graftcode Gateway over WebSocket or Streamable HTTP MCP.
              </p>
            </div>
            <span className="architecture-badge mono">Python 3.13 · Graftcode MCP</span>
          </div>

          <div className="orchestration-grid">
            {ORCHESTRATION_STEPS.map((step) => (
              <div key={step.num} className="orchestration-step">
                <div className="step-num-row">
                  <span className="step-badge mono">{step.num}</span>
                  <span className="step-fn-code mono">{step.method}</span>
                </div>
                <h3 className="step-heading">{step.title}</h3>
                <p className="step-body">{step.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Coverage & FAQ */}
        <section id="coverage" className="landing-section coverage-faq-section">
          <div className="coverage-col">
            <h2 className="section-title">Coverage &amp; policy guardrails</h2>
            <p className="section-subtitle">
              Designed around real domestic disruption workflows, carrier protection rules, and transparent auditability.
            </p>

            <div className="coverage-list">
              {COVERAGE_HIGHLIGHTS.map((item) => (
                <div key={item.label} className="coverage-row">
                  <div className="coverage-k">{item.label}</div>
                  <div className="coverage-v">{item.value}</div>
                  <div className="coverage-d">{item.detail}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="faq-col">
            <h2 className="section-title">Frequently asked questions</h2>
            <div className="faq-list">
              {LANDING_FAQS.map((faq, idx) => {
                const isOpen = openFaqIndex === idx;
                return (
                  <div key={faq.q} className={`faq-item ${isOpen ? "open" : ""}`}>
                    <button
                      type="button"
                      className="faq-trigger"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                    >
                      <span>{faq.q}</span>
                      <ChevronDown size={17} className="faq-chevron" />
                    </button>
                    {isOpen && <p className="faq-answer">{faq.a}</p>}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Closing Conversion Strip */}
        <section className="closing-band">
          <div className="closing-inner">
            <div>
              <h2 className="closing-title">Ready to rescue a disrupted trip?</h2>
              <p className="closing-copy">
                Launch the dedicated workspace to speak in Hinglish, compare alternate flights, copy PNR receipts, and watch the live method trace execute.
              </p>
            </div>
            <div className="closing-actions">
              <button
                type="button"
                className="primary-cta-btn large"
                onClick={() => onOpenApp()}
              >
                <span>Launch Recovery Desk</span>
                <ArrowUpRight size={16} />
              </button>
              <button
                type="button"
                className="outline-action-btn"
                onClick={() => onOpenApp(ROUTE_PREVIEWS[0].prompt)}
              >
                <Clock size={15} />
                <span>Run DEL → BLR Demo</span>
              </button>
            </div>
          </div>
        </section>
      </main>

      <footer className="landing-footer">
        <div className="landing-footer-inner">
          <div className="footer-brand">
            <span className="brand-title">TripRescue AI</span>
            <span className="footer-note">
              Autonomous flight disruption recovery powered by Python &amp; Graftcode Gateway
            </span>
          </div>
          <div className="footer-links">
            <button type="button" className="footer-link-btn" onClick={() => onOpenApp()}>
              Recovery Desk App
            </button>
            <a
              href={GRAFT_VISION_URL}
              target="_blank"
              rel="noreferrer"
              className="footer-link-anchor"
            >
              Graftcode Vision
            </a>
            <a href="#top" className="footer-link-anchor">
              Back to top
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
