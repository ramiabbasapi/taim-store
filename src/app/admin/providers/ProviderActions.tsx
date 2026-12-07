"use client";
import { useState, useTransition } from "react";
import { runProviderTest, setProviderActive } from "./actions";

export function ProviderTestButton({ id }: { id: number }) {
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();
  return <div className="flex flex-col items-end gap-1">
    <button type="button" disabled={pending} onClick={() => start(async () => {
      setMessage(""); const r = await runProviderTest(id); setMessage(r.ok ?? r.error ?? "تعذر الاختبار");
    })} className="rounded-xl bg-gradient-to-br from-acc2 to-acc px-4 py-2 text-sm font-bold text-white disabled:opacity-50">
      {pending ? "جارٍ الاختبار…" : "اختبار الاتصال"}
    </button>
    {message && <span className="max-w-56 text-end text-xs text-muted" role="status">{message}</span>}
  </div>;
}

export function ProviderToggleButton({ id, active }: { id: number; active: boolean }) {
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();
  return <div className="flex flex-col items-end gap-1">
    <button type="button" disabled={pending} onClick={() => start(async () => {
      const r = await setProviderActive(id, !active); setMessage(r.ok ?? r.error ?? "تعذر التحديث");
    })} className={`rounded-xl border px-3 py-2 text-sm font-bold disabled:opacity-50 ${active ? "border-err/40 text-err" : "border-ok/40 text-ok"}`}>
      {pending ? "جارٍ التحديث…" : active ? "إيقاف المزود" : "تفعيل المزود"}
    </button>
    {message && <span role="status" className="max-w-56 text-end text-xs text-muted">{message}</span>}
  </div>;
}
