"use client";
import { useState } from "react";

/** تبديل داكن/فاتح. نحفظ الاختيار في كوكي كي يقرأه الخادم ولا يحدث وميض عند التحميل. */
export function ThemeToggle({ initial }: { initial: "dark" | "light" }) {
  const [t, setT] = useState(initial);
  const toggle = () => {
    const n = t === "dark" ? "light" : "dark";
    setT(n);
    document.documentElement.dataset.theme = n;
    document.cookie = `theme=${n};path=/;max-age=31536000;samesite=lax`;
  };
  return (
    <button type="button" className="icon-btn" onClick={toggle}
      aria-label={t === "dark" ? "التبديل إلى الوضع الفاتح" : "التبديل إلى الوضع الداكن"}>
      <span aria-hidden="true">{t === "dark" ? "☀️" : "🌙"}</span>
    </button>
  );
}
