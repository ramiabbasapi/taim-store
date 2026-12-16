"use client";
import Image from "next/image";
import { useActionState, useCallback, useMemo, useRef, useState } from "react";
import { submitDeposit, type DepositState } from "@/app/account/wallet/actions";
import { Icon } from "@/components/icons";
import { useT } from "@/components/I18n";
import { fmtStoredCurrency } from "@/components/shop/format";
import { uuid } from "@/components/shop/uuid";
import { useDialogA11y } from "@/components/useDialogA11y";

export type DepositMethod = {
  id: number; name: string; currency: "USD" | "SYP"; min_amount: number; max_amount: number | null; fee_percent: number;
  account_info: string; instructions_ar: string; payment_mode: string; emoji: string | null; c1: string | null; c2: string | null; image_url?: string | null;
};

function Modal({ m, onClose }: { m: DepositMethod; onClose: () => void }) {
  const t = useT();
  const [state, run, pending] = useActionState<DepositState, FormData>(submitDeposit, undefined);
  const dialogRef = useRef<HTMLDivElement>(null);
  const idem = useMemo(uuid, []);
  const [amount, setAmount] = useState("");
  const [copied, setCopied] = useState(false);
  const auto = m.payment_mode === "automatic";
  const missingAccountInfo = !auto && !m.account_info.trim();

  useDialogA11y(dialogRef, true, onClose);

  // تقدير فقط: الرصيد النهائي يحسبه الخادم عند الاعتماد
  const n = Number(amount);
  const gross = Number.isFinite(n) && n > 0 ? n * (1 - (m.fee_percent || 0) / 100) : 0;
  const estimate = n > 0 ? fmtStoredCurrency(gross, m.currency) : "—";

  const copy = async () => { try { await navigator.clipboard.writeText(m.account_info); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* ignore */ } };

  return (
    <div className="modal-back" onClick={onClose}>
      <div ref={dialogRef} tabIndex={-1} className="modal-glass" role="dialog" aria-modal="true" aria-label={m.name} onClick={(e) => e.stopPropagation()}>
        <div className="mg-head"><h3>{m.name}</h3><span className="price-pill">{m.currency === "SYP" ? t("ل.س") : "USD"}</span></div>

        {state?.ok ? <>
          <p role="status" className="mg-msg ok">{state.ok}</p>
          {state.paymentUrl && <div className="mg-actions" style={{ gridTemplateColumns: "1fr" }}><a className="btn-buy" href={state.paymentUrl} target="_blank" rel="noopener noreferrer">{t("الانتقال إلى صفحة الدفع")} ↗</a></div>}
          <div className="mg-actions" style={{ gridTemplateColumns: "1fr" }}><button type="button" className="btn-cancel" onClick={onClose}>{t("إغلاق")}</button></div>
        </> : (
          <form action={run}>
            <input type="hidden" name="method" value={m.id} />
            {auto && <input type="hidden" name="idempotency_key" value={idem} />}

            {!auto && (
              <div className="mg-info">
                {m.account_info ? <>
                  <b>{t("حوّل المبلغ إلى")}</b>{m.account_info}
                  <div><button type="button" className="mg-copy" onClick={copy}><Icon name={copied ? "check" : "copy"} size={14} />{copied ? t("تم النسخ") : t("نسخ البيانات")}</button></div>
                </> : <p role="alert" className="mg-msg err">لم تُضف الإدارة بيانات التحويل لهذه الوسيلة بعد. لا ترسل أي مبلغ قبل ظهور عنوان التحويل؛ يرجى التواصل مع الدعم.</p>}
              </div>
            )}
            {m.instructions_ar && <div className="mg-info"><b>{t("تعليمات")}</b>{m.instructions_ar}</div>}

            <div className="mg-grid">
              <label className="mg-pill wide"><span>{t("المبلغ")} ({m.currency === "SYP" ? t("ل.س") : "USD"}) — {t("الحد الأدنى")} {m.min_amount}{m.max_amount ? ` · ${t("الأعلى")} ${m.max_amount}` : ""}</span>
                <input name="amount" type="number" step="0.001" required min={m.min_amount} max={m.max_amount ?? undefined} value={amount} onChange={(e) => setAmount(e.target.value)} dir="ltr" placeholder="0" />
              </label>
              <div className="mg-pill wide"><span>{t("سيُضاف إلى رصيدك (تقديري)")}</span><output dir="ltr" style={{ textAlign: "start" }}>{estimate}</output></div>
              {!auto && <>
                <label className="mg-pill wide"><span>{t("رقم التحويل / المرجع")}</span>
                  <input name="txn" required minLength={6} maxLength={64} pattern="[A-Za-z0-9\-]{6,64}" dir="ltr" autoComplete="off" placeholder={t("مثال: 123456789")} />
                </label>
                <label className="mg-pill wide"><span>{t("إثبات التحويل (JPG / PNG / WEBP / PDF حتى 5MB)")}</span>
                  <input name="proof" type="file" required accept="image/jpeg,image/png,image/webp,application/pdf" />
                </label>
              </>}
            </div>

            {state?.error && <p role="alert" className="mg-msg err">{state.error}</p>}
            <div className="mg-actions">
              <button className="btn-buy" disabled={pending || missingAccountInfo}>{pending ? t("جارٍ الإرسال…") : auto ? t("إنشاء رابط دفع آمن") : t("إرسال الطلب")}</button>
              <button type="button" className="btn-cancel" onClick={onClose}>{t("الغاء")}</button>
            </div>
            <p className="mg-note">{auto ? t("يُضاف الرصيد تلقائياً بعد تأكيد مزود الدفع.") : t("يُضاف الرصيد بعد مراجعة الإدارة لإثبات التحويل. سعر الصرف المعتمد يُطبَّق عند الاعتماد.")}</p>
          </form>
        )}
        <button type="button" className="mg-close" onClick={onClose} aria-label={t("إغلاق")}><Icon name="close" size={16} /></button>
      </div>
    </div>
  );
}

export function DepositMethods({ methods }: { methods: DepositMethod[] }) {
  const t = useT();
  const [sel, setSel] = useState<DepositMethod | null>(null);
  const close = useCallback(() => setSel(null), []);
  return <>
    <div className="method-grid">
      {methods.map((m) => (
        <button type="button" key={m.id} className="method-card" onClick={() => setSel(m)}>
          <span className="method-art" style={{ background: `linear-gradient(135deg, ${m.c1 ?? "#5b4ce1"}, ${m.c2 ?? "#22d3ee"})` }}>
            {m.payment_mode === "automatic" && <span className="badge-auto">{t("تلقائي")}</span>}
            {m.image_url ? <Image src={m.image_url} alt="" fill unoptimized sizes="(max-width:640px) 45vw, 220px" /> : <span className="method-emoji" aria-hidden="true">{m.emoji ?? "💳"}</span>}
          </span>
          <span>{m.name}</span>
          <span className="method-sub">{m.currency === "SYP" ? t("ل.س") : "USD"} · {t("الحد الأدنى")} {m.min_amount}</span>
        </button>
      ))}
    </div>
    {sel && <Modal key={sel.id} m={sel} onClose={close} />}
  </>;
}
