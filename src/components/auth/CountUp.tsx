"use client";
import { useEffect, useState } from "react";

/** عدّاد رقمي يرتفع مرة واحدة عند فتح الصفحة (يحترم تفضيل تقليل الحركة). */
export function CountUp({ to, ms = 1800 }: { to: number; ms?: number }) {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setV(to); return; }
    let raf = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / ms);
      setV(Math.round(to * (1 - Math.pow(1 - p, 4))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [to, ms]);
  return <span dir="ltr">{v.toLocaleString("en-US")}</span>;
}
