"use client";

import { useState } from "react";

export default function OrderRecipientFields({ fields, definitions = [], heading = "بيانات العميل المطلوبة للتنفيذ", adminOnly = false }: { fields: Record<string, unknown>; definitions?: Record<string, unknown>[]; heading?: string; adminOnly?: boolean }) {
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const labels = new Map(definitions.map((field) => [String(field.key), { label: String(field.label_ar || field.label_en || field.key), type: String(field.type || "text") }]));
  const entries = Object.entries(fields).filter(([, value]) => typeof value === "string" || typeof value === "number" || typeof value === "boolean");
  if (!entries.length) return null;
  return (
    <section className="mt-3 rounded-xl border border-line bg-black/5 p-3 dark:bg-white/5">
      <div className="mb-2 flex items-center justify-between gap-2"><b className="text-sm">{heading}</b>{adminOnly && <span className="text-xs text-muted">معلومات حساسة — للإدارة فقط</span>}</div>
      <div className="space-y-2">
        {entries.map(([key, value]) => {
          const definition = labels.get(key);
          const secret = definition?.type === "password" || /password|pass|secret|token/i.test(key);
          const text = String(value);
          return <div key={key} className="flex flex-wrap items-center justify-between gap-2 border-b border-line/60 pb-2 last:border-0 last:pb-0">
            <span className="text-xs text-muted">{definition?.label || key}</span>
            <div className="flex items-center gap-2">
              <b className="max-w-[220px] break-all text-sm" dir="ltr">{secret && !revealed[key] ? "••••••••" : text}</b>
              {secret && <button type="button" onClick={() => setRevealed((current) => ({ ...current, [key]: !current[key] }))} className="rounded-md border border-line px-2 py-1 text-xs">{revealed[key] ? "إخفاء" : "إظهار"}</button>}
            </div>
          </div>;
        })}
      </div>
    </section>
  );
}
