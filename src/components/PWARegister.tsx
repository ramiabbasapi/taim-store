"use client";

import { useEffect } from "react";

export function PWARegister() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    void navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch((error: unknown) => {
      if (process.env.NODE_ENV !== "production") console.error("TAIM STORE PWA registration failed", error);
    });
  }, []);
  return null;
}
