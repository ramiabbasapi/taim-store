"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { idleSignOut } from "@/app/(auth)/actions";

const IDLE_LIMIT = 60 * 60 * 1000;
const CHECK_INTERVAL = 15 * 1000;

export function IdleSessionGuard({ enabled }: { enabled: boolean }) {
  const [expired, setExpired] = useState(false);
  const lastActivity = useRef(Date.now());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const signingOut = useRef(false);

  const expire = useCallback(() => {
    if (signingOut.current) return;
    signingOut.current = true;
    setExpired(true);
    window.setTimeout(() => { void idleSignOut(); }, 1200);
  }, []);

  useEffect(() => {
    if (!enabled || expired) return;

    const check = () => {
      if (Date.now() - lastActivity.current >= IDLE_LIMIT) {
        expire();
        return;
      }
      timer.current = setTimeout(check, CHECK_INTERVAL);
    };

    const recordActivity = () => {
      lastActivity.current = Date.now();
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        if (Date.now() - lastActivity.current >= IDLE_LIMIT) expire();
        else recordActivity();
      }
    };

    timer.current = setTimeout(check, CHECK_INTERVAL);

    // Poll the server-side session registry so another device's login is reflected promptly.
    const sessionPoll = window.setInterval(async () => {
      try {
        const response = await fetch("/session-check", { cache: "no-store", credentials: "same-origin" });
        if (response.redirected) window.location.replace(response.url);
      } catch {
        // A temporary network issue must not sign out an otherwise valid local session.
      }
    }, 15000);

    const events: (keyof WindowEventMap)[] = ["pointerdown", "keydown", "touchstart", "scroll", "click"];
    events.forEach((event) => window.addEventListener(event, recordActivity, { passive: true }));
    let lastPointerMove = 0;
    const onPointerMove = () => {
      const now = Date.now();
      if (now - lastPointerMove > 10000) {
        lastPointerMove = now;
        recordActivity();
      }
    };
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      if (timer.current) clearTimeout(timer.current);
      window.clearInterval(sessionPoll);
      events.forEach((event) => window.removeEventListener(event, recordActivity));
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [enabled, expired, expire]);

  if (!enabled || !expired) return null;

  return (
    <div role="alertdialog" aria-modal="true" aria-labelledby="idle-session-title" style={{ position: "fixed", inset: 0, zIndex: 2147483000, display: "flex", alignItems: "center", justifyContent: "center", padding: 24, background: "radial-gradient(circle at 50% 35%,#0b3473 0%,#061a3d 48%,#030b1b 100%)", color: "#f8fbff", direction: "rtl", fontFamily: "inherit" }}>
      <div style={{ width: "100%", maxWidth: 560, minHeight: 420, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 22, textAlign: "center", border: "1px solid rgba(96,165,250,.28)", borderRadius: 28, padding: "42px 24px", background: "rgba(7,22,52,.72)", boxShadow: "0 24px 80px rgba(0,0,0,.35)" }}>
        <div style={{ width: 92, height: 92, display: "grid", placeItems: "center", borderRadius: 28, background: "linear-gradient(145deg,#168df5,#0754d5)", boxShadow: "0 0 42px rgba(20,130,255,.35)", fontSize: 42 }}>✓</div>
        <div style={{ fontSize: 30, lineHeight: 1.4, fontWeight: 800 }} id="idle-session-title">انتهت الجلسة بسبب عدم النشاط</div>
        <p style={{ margin: 0, maxWidth: 440, color: "#c5d6ef", fontSize: 18, lineHeight: 1.9 }}>تم تسجيل خروجك تلقائياً حفاظاً على أمان حسابك. يرجى تسجيل الدخول من جديد للمتابعة.</p>
        <div style={{ color: "#7dd3fc", fontSize: 16, fontWeight: 700 }}>جارٍ تسجيل الخروج…</div>
      </div>
    </div>
  );
}
