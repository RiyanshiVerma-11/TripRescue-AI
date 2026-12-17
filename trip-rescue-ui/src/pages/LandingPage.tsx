import { FormEvent, useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  ArrowRight,
  ArrowUpRight,
  Building2,
  Calculator,
  Check,
  ChevronDown,
  Clock,
  Copy,
  ExternalLink,
  FileText,
  Mic,
  Plane,
  ReceiptIndianRupee,
  Scale,
  ShieldCheck,
  SlidersHorizontal,
  Square,
  X,
} from "lucide-react";
import { FlightArcVisual } from "../components/FlightArcVisual";
import { GRAFT_VISION_URL } from "../graft/client";
import { useVoiceRescue } from "../hooks/useVoiceRescue";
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

interface AirportSelectProps {
  label: string;
  value: string;
  options: ReadonlyArray<{ code: string; city: string }>;
  onChange: (code: string) => void;
  ariaLabel: string;
}

function AirportSelect({
  label,
  value,
  options,
  onChange,
  ariaLabel,
}: AirportSelectProps) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    function handleOutsideClick(event: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }

    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }

    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [open]);

  const activeCity =
    options.find((opt) => opt.code === value)?.city ?? value;

  return (
    <div className="corridor-field airport-select-wrap" ref={wrapRef}>
      <span className="corridor-field-label">{label}</span>
      <button
        type="button"
        className={`airport-select-trigger ${open ? "open" : ""}`}
        aria-label={`${ariaLabel}: ${value} ${activeCity}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        title={`${value} · ${activeCity}`}
        onClick={() => setOpen((prev) => !prev)}
      >
        <span className="mono airport-trigger-code">{value}</span>
        <ChevronDown
          size={13}
          className={`airport-trigger-chevron ${open ? "rotated" : ""}`}
        />
      </button>

      {open && (
        <div
          className="airport-select-menu"
          role="listbox"
          aria-label={ariaLabel}
        >
          {options.map((opt) => {
            const selected = opt.code === value;
            return (
              <button
                key={opt.code}
                type="button"
                role="option"
                aria-selected={selected}
                className={`airport-select-option ${selected ? "selected" : ""}`}
                onClick={() => {
                  onChange(opt.code);
                  setOpen(false);
                }}
              >
                <span className="airport-opt-text">
                  <strong className="mono">{opt.code}</strong>
                  <span> · {opt.city}</span>
                </span>
                {selected && <Check size={13} />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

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
  const [escalationOpen, setEscalationOpen] = useState<boolean>(false);
  const [copiedEscalation, setCopiedEscalation] = useState<boolean>(false);

  const [workbenchRoute, setWorkbenchRoute] = useState<RoutePreview>(ROUTE_PREVIEWS[0]);
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);

  const {
    listening: voiceListening,
    voiceLang,
    setVoiceLang,
    voiceError,
    clearVoiceError,
    startListening,
    stopListening,
  } = useVoiceRescue({
    onInterimTranscript: (text) => setHeroInput(text),
    onFinalTranscript: (text) => setHeroInput(text),
  });

  useEffect(() => {
    if (!escalationOpen) return;
    function handleEscKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setEscalationOpen(false);
      }
    }
    document.addEventListener("keydown", handleEscKey);
    return () => document.removeEventListener("keydown", handleEscKey);
  }, [escalationOpen]);

  function handleHeroSubmit(e: FormEvent) {
    e.preventDefault();
    const query = heroInput.trim() || activeRoute.prompt;
    onOpenApp(query);
  }

  function handleOriginChange(nextOrigin: string) {
    setCustomOrigin(nextOrigin);
    if (nextOrigin === customDest) {
      const fallback = CUSTOM_CITY_OPTIONS.find((c) => c.code !== nextOrigin);
      if (fallback) setCustomDest(fallback.code);
    }
  }

  function launchCustomCorridor() {
    const orig = CUSTOM_CITY_OPTIONS.find((c) => c.code === customOrigin)?.city ?? customOrigin;
    const dest = CUSTOM_CITY_OPTIONS.find((c) => c.code === customDest)?.city ?? customDest;
    const statusText = customStatus === "cancelled" ? "cancel ho gayi" : "3 hours delay ho gayi";
    onOpenApp(`My ${orig} to ${dest} flight ${statusText}, sab manage kar do`);
  }

  // Compute live DGCA estimate aligned with CAR Section 3, Series M, Part IV
  const baseCap =
    calcBlockTime === "short" ? 5000 : calcBlockTime === "medium" ? 7500 : 10000;
  const estimatedCompensation =
    calcDisruption === "cancelled"
      ? Math.min(baseCap, calcFareInr)
      : 0;
  const mealVoucher = 500;
  const totalBenefit = estimatedCompensation + mealVoucher;

  const disruptionLabel =
    calcDisruption === "cancelled"
      ? "Flight cancelled (< 24h notice)"
      : calcDisruption === "delayed_3h"
        ? "Delayed 3+ hours"
        : "Delayed 2-3 hours";

  const blockLabel =
    calcBlockTime === "short"
      ? "Up to 1 hour"
      : calcBlockTime === "medium"
        ? "1 to 2 hours"
        : "Over 2 hours";

  const dynamicRuleSummary =
    calcDisruption === "cancelled"
      ? calcBlockTime === "short"
        ? `<24h notice + <=1h block time = up to INR 5,000 cap (100% fare limit) + meal voucher`
        : calcBlockTime === "medium"
          ? `<24h notice + 1-2h block time = up to INR 7,500 cap (100% fare limit) + meal voucher`
          : `<24h notice + >2h block time = up to INR 10,000 cap (100% of INR ${calcFareInr.toLocaleString("en-IN")} fare) + meal voucher`
      : calcDisruption === "delayed_3h"
        ? `3+ hour departure delay = free alternate routing or INR ${calcFareInr.toLocaleString("en-IN")} full refund + INR 500 meal care`
        : `2-3 hour delay = complimentary airport refreshment / meal voucher (INR 500)`;

  const escalationDraftText = [
    `Subject: Statutory Compensation & Disruption Grievance under DGCA CAR Section 3, Series M, Part IV`,
    ``,
    `To: Nodal Officer / Appellate Authority (Airline Customer Relations & AirSewa Grievance Cell),`,
    ``,
    `I am filing a formal passenger grievance regarding severe flight disruption on my booking:`,
    `- Disruption Type: ${disruptionLabel}`,
    `- Scheduled Flight Block Time: ${blockLabel}`,
    `- Original Ticket Fare Paid: INR ${calcFareInr.toLocaleString("en-IN")}`,
    `- Applicable Regulation: DGCA Civil Aviation Requirements (CAR), Section 3 - Air Transport, Series 'M', Part IV`,
    ``,
    `Statutory Entitlements Requested:`,
    `1. Statutory DGCA compensation amount: INR ${estimatedCompensation.toLocaleString("en-IN")}`,
    `2. Complimentary airport meals & refreshments voucher: INR ${mealVoucher}`,
    `3. Alternate flight rebooking at zero fare difference (or full refund per passenger election)`,
    calcHotelProtected
      ? `4. Downstream hotel late check-in fee waiver acknowledgment (room held without late penalty)`
      : `4. Written confirmation of disruption cause and operational log for insurance filing`,
    ``,
    `Per DGCA CAR guidelines, please process the statutory payout / voucher confirmation within 7 business days and share the grievance reference number.`,
    ``,
    `Submitted via TripRescue AI Pre-Filing Assistant`,
    `Reference Portal: https://airsewa.gov.in/`,
  ].join("\n");

  async function handleCopyEscalationDraft() {
    try {
      await navigator.clipboard.writeText(escalationDraftText);
    } catch {
      const helper = document.createElement("textarea");
      helper.value = escalationDraftText;
      helper.setAttribute("readonly", "");
      helper.style.position = "absolute";
      helper.style.left = "-9999px";
      document.body.appendChild(helper);
      helper.select();
      document.execCommand("copy");
      document.body.removeChild(helper);
    }
    setCopiedEscalation(true);
    window.setTimeout(() => setCopiedEscalation(false), 2200);
  }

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
                <AirportSelect
                  label="From"
                  value={customOrigin}
                  options={CUSTOM_CITY_OPTIONS}
                  onChange={handleOriginChange}
                  ariaLabel="Origin city"
                />

                <AirportSelect
                  label="To"
                  value={customDest}
                  options={CUSTOM_CITY_OPTIONS.filter((c) => c.code !== customOrigin)}
                  onChange={setCustomDest}
                  ariaLabel="Destination city"
                />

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
                  onChange={(e) => {
                    if (voiceError) clearVoiceError();
                    setHeroInput(e.target.value);
                  }}
                  placeholder="Or type/speak PNR or Hinglish (e.g. DEL882, SG-104, Mumbai se Goa delay)..."
                  aria-label="Enter a disrupted flight, PNR, or Hinglish query"
                />
                <div className="hero-voice-controls">
                  <button
                    type="button"
                    className="hero-voice-lang"
                    onClick={() =>
                      setVoiceLang((prev) => (prev === "en-IN" ? "hi-IN" : "en-IN"))
                    }
                    title="Switch voice recognition language between English (India) and Hinglish/Hindi"
                    disabled={voiceListening}
                  >
                    {voiceLang === "hi-IN" ? "HI-IN" : "EN-IN"}
                  </button>
                  <button
                    type="button"
                    className={`hero-mic-btn ${voiceListening ? "listening" : ""}`}
                    onClick={voiceListening ? stopListening : startListening}
                    aria-pressed={voiceListening}
                    aria-label={
                      voiceListening
                        ? "Stop voice input"
                        : "Start Hinglish or English voice input"
                    }
                    title={
                      voiceListening
                        ? "Stop listening"
                        : "Speak your flight, PNR, or disruption"
                    }
                  >
                    {voiceListening ? <Square size={12} /> : <Mic size={14} />}
                    {voiceListening && <span className="hero-mic-pulse" aria-hidden="true" />}
                  </button>
                </div>
                <button type="submit" className="quick-flight-submit">
                  Launch in Desk
                </button>
              </form>

              {(voiceListening || voiceError) && (
                <div className={`hero-voice-feedback ${voiceError ? "error" : "listening"}`}>
                  <span>
                    {voiceListening
                      ? `Listening (${voiceLang === "hi-IN" ? "Hinglish / Hindi" : "English IN"}) — speak your flight, PNR, or route...`
                      : voiceError}
                  </span>
                  {voiceError && !voiceListening && (
                    <button
                      type="button"
                      className="hero-voice-dismiss"
                      onClick={clearVoiceError}
                      aria-label="Dismiss voice notice"
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
              )}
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

              <div className="dgca-statutory-badge" role="note" aria-label="DGCA statutory rule reference">
                <div className="dgca-statutory-head">
                  <Scale size={14} />
                  <span>DGCA CAR Section 3, Series M, Part IV</span>
                </div>
                <p className="dgca-statutory-reason">{dynamicRuleSummary}</p>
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
                  <span>Hotel late check-in protection</span>
                  <strong className="mono">
                    {calcHotelProtected ? "Late fee waived" : "Not included"}
                  </strong>
                </div>
                <div className="calc-break-row">
                  <span>Protected rebooking fare difference</span>
                  <strong className="mono signal-ok-text">INR 0</strong>
                </div>
              </div>

              <div className="calc-cta-stack">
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
                <button
                  type="button"
                  className="calc-draft-btn"
                  onClick={() => {
                    setCopiedEscalation(false);
                    setEscalationOpen(true);
                  }}
                >
                  <FileText size={14} />
                  <span>Generate Escalation Draft</span>
                </button>
              </div>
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

      {escalationOpen && (
        <div
          className="escalation-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="escalation-modal-title"
          onClick={() => setEscalationOpen(false)}
        >
          <div
            className="escalation-modal-card"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="escalation-modal-head">
              <div>
                <div className="escalation-modal-kicker mono">
                  DGCA CAR Section 3, Series M, Part IV
                </div>
                <h3 id="escalation-modal-title" className="escalation-modal-title">
                  AirSewa &amp; Airline Grievance Escalation Draft
                </h3>
              </div>
              <button
                type="button"
                className="escalation-close-btn"
                onClick={() => setEscalationOpen(false)}
                aria-label="Close escalation draft modal"
              >
                <X size={16} />
              </button>
            </div>

            <p className="escalation-modal-desc">
              Pre-filled with your selected disruption ({disruptionLabel}), block duration ({blockLabel}), and estimated statutory claim (INR {estimatedCompensation.toLocaleString("en-IN")}).
            </p>

            <textarea
              className="escalation-draft-textarea mono"
              readOnly
              value={escalationDraftText}
              rows={13}
              aria-label="Escalation grievance draft text"
            />

            <div className="escalation-modal-actions">
              <button
                type="button"
                className="primary-cta-btn"
                onClick={handleCopyEscalationDraft}
              >
                {copiedEscalation ? <Check size={15} /> : <Copy size={15} />}
                <span>
                  {copiedEscalation ? "Copied Escalation Draft" : "Copy Escalation Draft"}
                </span>
              </button>
              <a
                href="https://airsewa.gov.in/"
                target="_blank"
                rel="noopener noreferrer"
                className="escalation-portal-link"
              >
                <span>Open AirSewa Portal</span>
                <ExternalLink size={14} />
              </a>
            </div>
          </div>
        </div>
      )}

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
