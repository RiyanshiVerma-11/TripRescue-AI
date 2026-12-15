import { useCallback, useEffect, useState } from "react";
import { MotionConfig } from "framer-motion";
import { checkGatewayHealth } from "./graft/client";
import { LandingPage } from "./pages/LandingPage";
import { RecoveryApp } from "./pages/RecoveryApp";

type AppView = "landing" | "app";

function readViewFromUrl(): AppView {
  if (typeof window === "undefined") return "landing";
  const path = window.location.pathname.toLowerCase();
  const hash = window.location.hash.toLowerCase();
  if (path === "/app" || path.startsWith("/app/") || hash === "#/app") {
    return "app";
  }
  return "landing";
}

export default function App() {
  const [view, setView] = useState<AppView>(readViewFromUrl);
  const [gatewayUp, setGatewayUp] = useState<boolean | null>(null);
  const [pendingPrompt, setPendingPrompt] = useState<string | null>(null);

  useEffect(() => {
    void checkGatewayHealth().then(setGatewayUp);
  }, []);

  useEffect(() => {
    document.title =
      view === "app"
        ? "Recovery Desk — TripRescue AI"
        : "TripRescue AI — Autonomous Flight Disruption Concierge";
  }, [view]);

  useEffect(() => {
    const syncView = () => {
      setView(readViewFromUrl());
    };
    window.addEventListener("popstate", syncView);
    window.addEventListener("hashchange", syncView);
    return () => {
      window.removeEventListener("popstate", syncView);
      window.removeEventListener("hashchange", syncView);
    };
  }, []);

  const navigateTo = useCallback((target: AppView, initialPrompt?: string) => {
    setPendingPrompt(initialPrompt?.trim() ? initialPrompt.trim() : null);

    try {
      const nextUrl = target === "app" ? "/app" : "/";
      if (window.location.pathname !== nextUrl) {
        window.history.pushState({ view: target }, "", nextUrl);
      }
    } catch {
      window.location.hash = target === "app" ? "#/app" : "";
    }

    setView(target);
    window.scrollTo({ top: 0, behavior: "auto" });
  }, []);

  const consumePendingPrompt = useCallback(() => {
    setPendingPrompt(null);
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      {view === "app" ? (
        <RecoveryApp
          gatewayUp={gatewayUp}
          onGatewayStatusChange={setGatewayUp}
          pendingPrompt={pendingPrompt}
          onConsumePendingPrompt={consumePendingPrompt}
          onNavigateLanding={() => navigateTo("landing")}
        />
      ) : (
        <LandingPage
          gatewayUp={gatewayUp}
          onOpenApp={(prompt) => navigateTo("app", prompt)}
        />
      )}
    </MotionConfig>
  );
}
