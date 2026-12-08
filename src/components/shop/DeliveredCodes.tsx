"use client";

import { useState } from "react";

export function DeliveredCodes({ codes }: { codes: string[] }) {
  const [copied, setCopied] = useState<number | null>(null);
  const [error, setError] = useState("");

  async function copy(code: string, index: number) {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(index);
      setError("");
    } catch {
      setCopied(null);
      setError("تعذر النسخ تلقائياً؛ حدّد الكود وانسخه يدوياً.");
    }
  }

  return (
    <section className="mt-3 space-y-2 rounded-xl border border-acc/30 bg-acc/5 p-3" aria-label="الأكواد الرقمية المسلّمة">
      <h3 className="text-sm font-bold text-acc">أكوادك الرقمية</h3>
      {codes.map((code, index) => (
        <div key={`${index}:${code}`} className="flex items-center gap-2">
          <code dir="ltr" className="min-w-0 flex-1 break-all rounded-lg bg-black/10 p-2 text-start text-sm">{code}</code>
          <button type="button" onClick={() => void copy(code, index)} className="shrink-0 rounded-lg border border-line px-3 py-2 text-xs">
            {copied === index ? "تم النسخ" : "نسخ"}
          </button>
        </div>
      ))}
      {error && <p role="alert" className="text-xs text-red-500">{error}</p>}
    </section>
  );
}
