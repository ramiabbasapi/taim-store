"use client";

import { useState, useTransition } from "react";
import { getServerOutboundIp } from "./actions";

export default function OutboundIpCheck() {
  const [ip, setIp] = useState("");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  function checkIp() {
    setError("");
    setIp("");
    startTransition(async () => {
      try {
        const result = await getServerOutboundIp();
        setIp(result.ip);
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "تعذر تنفيذ الفحص.");
      }
    });
  }

  return (
    <section className="rounded-2xl border border-line bg-panel p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">تشخيص اتصال Railway</h2>
          <p className="mt-1 text-sm text-muted">يعرض عنوان IP الخارجي لخدمة الموقع نفسها، دون إرسال أي طلب إلى HalabTech أو تنفيذ عمليات شراء.</p>
        </div>
        <button type="button" onClick={checkIp} disabled={pending} className="rounded-xl bg-acc px-4 py-3 text-sm font-bold text-white disabled:opacity-60">
          {pending ? "جارٍ الفحص..." : "فحص عنوان IP"}
        </button>
      </div>
      {ip && <div className="mt-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4">
        <p className="text-xs text-muted">عنوان الخروج الحالي لخدمة الموقع</p>
        <p className="mt-1 select-all font-mono text-xl font-bold" dir="ltr">{ip}</p>
        <p className="mt-2 text-xs text-muted">قارن هذا العنوان مع API IP الظاهر في حساب HalabTech.</p>
      </div>}
      {error && <p role="alert" className="mt-3 text-sm text-red-400">{error}</p>}
    </section>
  );
}
