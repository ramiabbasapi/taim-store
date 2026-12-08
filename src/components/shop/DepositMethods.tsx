"use client";
import Image from "next/image";
import { useActionState, useCallback, useEffect, useMemo, useState } from "react";
import { submitDeposit, type DepositState } from "@/app/account/wallet/actions";
import { Icon } from "@/components/icons";
import { fmtUsd } from "@/components/shop/format";
import { uuid } from "@/components/shop/uuid";

export type DepositMethod = {
  id: number; name: string; currency: "USD" | "SYP"; min_amount: number; max_amount: number | null; fee_percent: number;
  account_info: string; instructions_ar: string; payment_mode: string; emoji: string | null; c1: string | null; c2: string | null; image_url?: string | null;
};

function Modal({ m, rate, onClose }: { m: DepositMethod; rate: number; onClose: () => void }) {
  const [state, run, pending] = useActionState<DepositState, FormData>(submitDeposit, undefined);
  const idem = useMemo(uuid, []);
  const [amount, setAmount] = useState("");
  const [copied, setCopied] = useState(false);
  const auto = m.payment_mode === "automatic";

  useEffect(() => {
    document.body.classList.add("modal-open");
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", esc);
    return () => { document.body.classList.remove("modal-open"); window.removeEventListener("keydown", esc); };
  }, [onClose]);

  // تقدير فقط: الرصيد النهائي يحسبه الخادم عند الاعتماد
  const n = Number(amount);
  const gross = Number.isFinite(n) && n > 0 ? n * (1 - (m.fee_percent || 0) / 100) : 0;
  const estimate = m.currency === "USD" ? gross : rate > 0 ? gross / rate : null;

  const copy = async () => { try { await navigator.clipboard.writeText(m.account_info); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* ignore */ } };

  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal-glass" role="dialog" aria-modal="true" aria-label={m.name} onClick={(e) => e.stopPropagation()}>
        <div className="mg-head"><h3>{m.name}</h3><span className="price-pill">{m.currency === "SYP" ? "ل.س" : "USD"}</span></div>

        {state?.ok ? <>
          <p role="status" className="mg-msg ok">{state.ok}</p>
          {state.paymentUrl && <div className="mg-actions" style={{ gridTemplateColumns: "1fr" }}><a className="btn-buy" href={state.paymentUrl} target="_blank" rel="noopener noreferrer">الانتقال إلى صفحة الدفع ↗</a></div>}
          <div className="mg-actions" style={{ gridTemplateColumns: "1fr" }}><button type="button" className="btn-cancel" onClick={onClose}>إغلاق</button></div>
        </> : (
          <form action={run}>
            <input type="hidden" name="method" value={m.id} />
            {auto && <input type="hidden" name="idempotency_key" value={idem} />}

            {!auto && m.account_info && (
              <div className="mg-info"><b>حوّل المبلغ إلى</b>{m.account_info}
                <div><button type="button" className="mg-copy" onClick={copy}><Icon name={copied ? "check" : "copy"} size={14} />{copied ? "تم النسخ" : "نسخ البيانات"}</button></div>
              </div>
            )}
            {m.instructions_ar && <div className="mg-info"><b>تعليمات</b>{m.instructions_ar}</div>}

            <div className="mg-grid">
              <label className="mg-pill wide"><span>المبلغ ({m.currency === "SYP" ? "ل.س" : "USD"}) — الحد الأدنى {m.min_amount}{m.max_amount ? ` · الأعلى ${m.max_amount}` : ""}</span>
                <input name="amount" type="number" step="0.001" required min={m.min_amount} max={m.max_amount ?? undefined} value={amount} onChange={(e) => setAmount(e.target.value)} dir="ltr" placeholder="0" />
              </label>
              <div className="mg-pill wide"><span>سيُضاف إلى رصيدك (تقديري)</span><output dir="ltr" style={{ textAlign: "start" }}>{estimate === null ? "—" : fmtUsd(estimate)}</output></div>
              {!auto && <>
                <label className="mg-pill wide"><span>رقم التحويل / المرجع</span>
                  <input name="txn" required minLength={6} maxLength={64} pattern="[A-Za-z0-9\-]{6,64}" dir="ltr" autoComplete="off" placeholder="مثال: 123456789" />
                </label>
                <label className="mg-pill wide"><span>إثبات التحويل (JPG / PNG / WEBP / PDF حتى 5MB)</span>
                  <input name="proof" type="file" required accept="image/jpeg,image/png,image/webp,application/pdf" />
                </label>
              </>}
            </div>

            {state?.error && <p role="alert" className="mg-msg err">{state.error}</p>}
            <div className="mg-actions">
              <button className="btn-buy" disabled={pending}>{pending ? "جارٍ الإرسال…" : auto ? "إنشاء رابط دفع آمن" : "إرسال الطلب"}</button>
              <button type="button" className="btn-cancel" onClick={onClose}>الغاء</button>
            </div>
            <p className="mg-note">{auto ? "يُضاف الرصيد تلقائياً بعد تأكيد مزود الدفع." : "يُضاف الرصيد بعد مراجعة الإدارة لإثبات التحويل. سعر الصرف المعتمد يُطبَّق عند الاعتماد."}</p>
          </form>
        )}
        <button type="button" className="mg-close" onClick={onClose} aria-label="إغلاق"><Icon name="close" size={16} /></button>
      </div>
    </div>
  );
}

export function DepositMethods({ methods, rate }: { methods: DepositMethod[]; rate: number }) {
  const [sel, setSel] = useState<DepositMethod | null>(null);
  const close = useCallback(() => setSel(null), []);
  return <>
    <div className="method-grid">
      {methods.map((m) => (
        <button type="button" key={m.id} className="method-card" onClick={() => setSel(m)}>
          <span className="method-art" style={{ background: `linear-gradient(135deg, ${m.c1 ?? "#5b4ce1"}, ${m.c2 ?? "#22d3ee"})` }}>
            {m.payment_mode === "automatic" && <span className="badge-auto">تلقائي</span>}
            {m.image_url ? <Image src={m.image_url} alt="" fill unoptimized sizes="(max-width:640px) 45vw, 220px" /> : <span className="method-emoji" aria-hidden="true">{m.emoji ?? "💳"}</span>}
          </span>
          <span>{m.name}</span>
          <span className="method-sub">{m.currency === "SYP" ? "ل.س" : "USD"} · الحد الأدنى {m.min_amount}</span>
        </button>
      ))}
    </div>
    {sel && <Modal key={sel.id} m={sel} rate={rate} onClose={close} />}
  </>;
}
