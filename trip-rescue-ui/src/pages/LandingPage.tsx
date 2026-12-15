import { FormEvent, useState } from "react";
import { motion } from "framer-motion";
import {
  ArrowRight,
  ArrowUpRight,
  Building2,
  Check,
  ChevronDown,
  Clock,
  MessageSquareText,
  Plane,
  ReceiptIndianRupee,
  ShieldCheck,
  X,
} from "lucide-react";
import { FlightArcVisual } from "../components/FlightArcVisual";
import { GRAFT_VISION_URL } from "../graft/client";
import {
  COMPARISON_ROWS,
  COVERAGE_HIGHLIGHTS,
  LANDING_FAQS,
  ORCHESTRATION_STEPS,
  ROUTE_PREVIEWS,
  RoutePreview,
} from "../data/routes";

interface LandingPageProps {
  gatewayUp: boolean | null;
  onOpenApp: (initialPrompt?: string) => void;
}

export function LandingPage({ gatewayUp, onOpenApp }: LandingPageProps) {
  const [heroInput, setHeroInput] = useState("");
  const [activeRoute, setActiveRoute] = useState<RoutePreview>(ROUTE_PREVIEWS[0]);
  const [workbenchRoute, setWorkbenchRoute] = useState<RoutePreview>(ROUTE_PREVIEWS[0]);
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);

  function handleHeroSubmit(e: FormEvent) {
    e.preventDefault();
    const query = heroInput.trim() || activeRoute.prompt;
    onOpenApp(query);
  }

  return (
    <div className="landing-root">
      <header className="landing-header">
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
            <a href="#why-triprescue" className="landing-nav-link">
              Why TripRescue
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
              title="Status of the live Python Graftcode backend on port 80"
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
              className="primary-cta-btn"
              onClick={() => onOpenApp()}
            >
              <span>Open Recovery Desk</span>
              <ArrowUpRight size={15} />
            </button>
          </div>
        </div>
      </header>

      <main id="top">
        {/* Hero */}
        <section className="landing-hero">
          <div className="landing-hero-copy">
            <motion.div
              className="hero-pill-note"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35 }}
            >
              <ShieldCheck size={15} />
              <span>Built for Indian domestic flights, hotels, and DGCA claims</span>
            </motion.div>

            <motion.h1
              className="landing-headline"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.05 }}
            >
              Flight cancelled at the gate? Rescue your whole trip in one message.
            </motion.h1>

            <motion.p
              className="landing-lead"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.12 }}
            >
              Stop juggling airline hold lines, hotel front desks, and refund forms. Describe your delay or cancellation once in Hinglish or English — TripRescue AI rebooks your earliest protected seat, shifts hotel check-in with fee waiver, and submits your DGCA claim inside a dedicated recovery desk.
            </motion.p>

            <motion.form
              className="hero-launcher-form"
              onSubmit={handleHeroSubmit}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.18 }}
            >
              <div className="hero-launcher-box">
                <MessageSquareText size={18} className="launcher-icon" aria-hidden="true" />
                <input
                  type="text"
                  className="hero-launcher-input"
                  value={heroInput}
                  onChange={(e) => setHeroInput(e.target.value)}
                  placeholder={activeRoute.prompt}
                  aria-label="Enter a disrupted flight, PNR, or Hinglish query"
                />
                <button type="submit" className="launcher-submit-btn">
                  <span>Start Rescue</span>
                  <ArrowRight size={15} />
                </button>
              </div>

              <div className="hero-sample-row">
                <span className="sample-prefix">Try a corridor:</span>
                {ROUTE_PREVIEWS.map((route) => (
                  <button
                    key={route.id}
                    type="button"
                    className={`sample-chip ${activeRoute.id === route.id ? "selected" : ""}`}
                    onClick={() => {
                      setActiveRoute(route);
                      setHeroInput(route.prompt);
                    }}
                  >
                    <span className="mono">
                      {route.originCode} → {route.destCode}
                    </span>
                    <span>{route.flightNumber}</span>
                  </button>
                ))}
              </div>
            </motion.form>

            <div className="hero-secondary-row">
              <button
                type="button"
                className="secondary-cta-btn"
                onClick={() => onOpenApp()}
              >
                Enter Chatbot Workspace
              </button>
              <a href="#scenarios" className="text-anchor-link">
                Preview real case resolutions
              </a>
            </div>
          </div>

          <FlightArcVisual
            activeRoute={activeRoute}
            onSelectRoute={setActiveRoute}
            onLaunchScenario={(route) => onOpenApp(route.prompt)}
          />
        </section>

        {/* Grounded Proof Metrics */}
        <section className="proof-strip" aria-label="Product guarantees">
          <div className="proof-strip-inner">
            <div className="proof-item">
              <div className="proof-value mono">4 actions</div>
              <div className="proof-desc">Flight, seat, hotel, and claim chained automatically</div>
            </div>
            <div className="proof-item">
              <div className="proof-value mono">INR 0</div>
              <div className="proof-desc">Protected waiver fare difference prioritized first</div>
            </div>
            <div className="proof-item">
              <div className="proof-value mono">+45 min</div>
              <div className="proof-desc">Transfer buffer added cleanly to hotel check-in</div>
            </div>
            <div className="proof-item">
              <div className="proof-value">Hinglish &amp; English</div>
              <div className="proof-desc">Understands natural queries, PNRs, and flight codes</div>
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

        {/* Interactive Midnight Navy Scenario Workbench */}
        <section id="scenarios" className="workbench-band">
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
                          className={`scenario-status-tag ${
                            route.isCancelled ? "tag-cancelled" : "tag-delayed"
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
                    Opens the live chatbot workspace and executes all 4 backend calls
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Sequential 4-Step Chain */}
        <section id="how-it-works" className="landing-section">
          <div className="section-header-split">
            <div>
              <h2 className="section-title">How one prompt executes four live recovery steps</h2>
              <p className="section-subtitle">
                Under the hood, the Recovery Desk chains four typed Python methods on Graftcode Gateway over WebSocket or Streamable HTTP MCP.
              </p>
            </div>
            <span className="architecture-badge mono">Python 3.13 · Graftcode :80</span>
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
                Launch the dedicated chatbot workspace to test custom Hinglish queries, compare alternate flights, copy PNR receipts, and watch the 4-step tool trace run live.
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
