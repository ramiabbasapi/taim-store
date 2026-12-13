"use client";
import Link from "next/link";
import { useActionState, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { placeOrder } from "@/app/products/actions";
import { toggleFavorite } from "@/app/products/favorite-actions";
import { useT } from "@/components/I18n";
import { Icon } from "@/components/icons";
import { fmtCurrency } from "@/components/shop/format";
import { uuid } from "@/components/shop/uuid";
import { useDialogA11y } from "@/components/useDialogA11y";
import type { ShopCurrency, ShopProduct } from "@/components/shop/types";


/**
 * نافذة الشراء. السعر المعروض هنا للعرض فقط: الخادم (place_order_v3) يعيد حسابه من قاعدة البيانات
 * بما فيه خصم VIP وسعر الصرف، ولا يثق بأي رقم يأتي من المتصفح.
 */
export function BuyModal({ product: p, currencies, rate, loggedIn, preferredCurrency = "USD", favorite = false, onClose }: { product: ShopProduct; currencies: ShopCurrency[]; rate: number; loggedIn: boolean; preferredCurrency?: "USD" | "SYP"; favorite?: boolean; onClose: () => void }) {
  const t = useT();
  const [state, run, pending] = useActionState(placeOrder, undefined);
  const dialogRef = useRef<HTMLDivElement>(null);
  const [fav, setFav] = useState(favorite);
  const [, startFav] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);
  const [reviewPhase, setReviewPhase] = useState<"idle" | "countdown" | "ready">("idle");
  const [countdown, setCountdown] = useState(10);
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({});
  const heart = () => { if (!loggedIn) return; const next = !fav; setFav(next); startFav(async () => { const r = await toggleFavorite(p.id); if (!r.ok) setFav(!next); else if (r.on !== undefined) setFav(r.on); }); };
  const idem = useMemo(uuid, []);
  const allowed = currencies.filter((c) => c.code === "USD" || c.code === "SYP");
  const [currency, setCurrency] = useState<"USD" | "SYP">(preferredCurrency);
  const hasVariants = p.variants.length > 0;
  const fixedPackage = p.purchaseModel === "fixed_packages_with_id";
  const instantPurchase = p.purchaseModel === "instant_purchase";
  const showQuantity = !fixedPackage && (!instantPurchase || p.maxQty > 1 || p.minQty > 1);
  const maxQty = p.deliveryType === "stock_codes" ? Math.min(100, p.maxQty) : p.maxQty;
  const [variantId, setVariantId] = useState<number | "">(p.variants[0]?.id ?? "");
  const [qty, setQty] = useState<number>(fixedPackage || (instantPurchase && hasVariants) ? 1 : p.minQty);

  useDialogA11y(dialogRef, true, onClose);

  const useVariantPrice = hasVariants && (fixedPackage || instantPurchase);
  const unit = useVariantPrice ? (p.variants.find((v) => v.id === variantId)?.price ?? 0) : p.unitPrice;
  const minChargeQty = unit > 0 ? Math.ceil(0.005 / unit) : Number.MAX_SAFE_INTEGER;
  const effectiveMinQty = Math.max(hasVariants ? 1 : p.minQty, minChargeQty);
  const maxAllowedQty = hasVariants ? Math.min(100, maxQty) : maxQty;
  const canMeetMinimum = fixedPackage ? unit >= 0.005 : effectiveMinQty <= maxAllowedQty;
  const safeQty = fixedPackage ? 1 : canMeetMinimum && Number.isFinite(qty) && qty > 0 ? Math.max(effectiveMinQty, Math.min(qty, maxAllowedQty)) : canMeetMinimum ? effectiveMinQty : 0;
  const show = (usd: number) => fmtCurrency(usd, currency, rate, t("ل.س"));
  const showTotal = (usd: number) => fmtCurrency(Math.round(usd * 100) / 100, currency, rate, t("ل.س"));
  const canCheckout = (currency !== "SYP" || rate > 0) && canMeetMinimum;
  const kindLabel = p.purchaseKind === "topup" ? "شحن حساب" : p.purchaseKind === "card" ? "بطاقة رقمية" : "خدمة رقمية";
  const kindHint = fixedPackage
    ? "اختر باقة ثابتة ثم أدخل Player ID أو بيانات الحساب."
    : instantPurchase
      ? "اختر الفئة وحدد الكمية إذا كانت متاحة، ثم أكمل الشراء مباشرة."
      : "أدخل المعرّف أو بيانات التنفيذ وحدد الكمية المطلوبة.";
  const fields = p.deliveryType === "stock_codes" || instantPurchase
    ? []
    : [...p.requiredFields, ...p.optionalFields];
  const displayFields = fields.length ? fields : (p.deliveryType === "stock_codes" || instantPurchase ? [] : [{
    key: "target",
    label: p.targetLabel,
    type: "text" as const,
    required: true,
    placeholder: p.targetLabel,
  }]);

  useEffect(() => {
    if (fixedPackage || !canMeetMinimum) return;
    setQty((current) => Math.max(effectiveMinQty, Math.min(current || effectiveMinQty, maxAllowedQty)));
  }, [fixedPackage, canMeetMinimum, effectiveMinQty, maxAllowedQty]);

  useEffect(() => {
    if (reviewPhase !== "countdown") return;
    if (countdown <= 0) {
      setReviewPhase("ready");
      return;
    }
    const timer = window.setTimeout(() => setCountdown((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [reviewPhase, countdown]);

  const beginReview = () => {
    if (!canCheckout || !formRef.current?.reportValidity()) return;
    setCountdown(10);
    setReviewPhase("countdown");
  };
  const cancelReview = () => {
    setCountdown(10);
    setReviewPhase("idle");
  };

  return (
    <div className="modal-back" onClick={onClose}>
      <div ref={dialogRef} tabIndex={-1} className="modal-glass" role="dialog" aria-modal="true" aria-label={p.name} onClick={(e) => e.stopPropagation()}>
        <div className="mg-head"><div><span className="mg-kind">{kindLabel}</span><h3 style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 5 }}>{p.name}{loggedIn && <button type="button" onClick={heart} aria-pressed={fav} aria-label={t("المفضلة")} style={{ border: 0, background: "none", color: "inherit", cursor: "pointer", display: "grid", placeItems: "center", padding: 0 }}><Icon name="heart" size={22} fill={fav ? "currentColor" : "none"} /></button>}</h3></div><span className="price-pill">{show(unit)}</span></div>

        <form ref={formRef} action={run}>
          <input type="hidden" name="product" value={p.id} />
          <input type="hidden" name="idem" value={idem} />
          <input type="hidden" name="currency" value={currency} />
          <input type="hidden" name="variant" value={useVariantPrice ? variantId : ""} />
          <input type="hidden" name="fields" value={JSON.stringify(fieldValues)} />

          <p className="mg-kind-copy">{kindHint}</p>
          {currency === "SYP" && rate <= 0 && <p role="alert" className="mg-msg err">{t("سعر صرف الليرة غير مضبوط حالياً. لا يمكن تأكيد الطلب بهذه العملة حتى تضبط الإدارة سعر الصرف.")}</p>}
          {!canMeetMinimum && <p role="alert" className="mg-msg err">قيمة هذا المنتج أقل من الحد الأدنى القابل للخصم من المحفظة. زِد الكمية أو اطلب من الإدارة تعديل السعر/الحد الأدنى.</p>}
          {allowed.length > 1 && (
            <div className="mg-chips" role="group" aria-label={t("العملة")}>
              {allowed.map((c) => <button type="button" key={c.code} className="mg-chip" aria-pressed={currency === c.code} onClick={() => setCurrency(c.code)}>{c.code === "SYP" ? t("ل.س") : t("$ دولار")}</button>)}
            </div>
          )}
          {useVariantPrice && (
            <div className="mg-chips" role="group" aria-label={t("الباقة")}>
              {p.variants.map((v) => <button type="button" key={v.id} className="mg-chip" aria-pressed={variantId === v.id} onClick={() => setVariantId(v.id)}>{v.name} · {show(v.price)}</button>)}
            </div>
          )}

          <div className="mg-grid">
            {showQuantity ? <label className="mg-pill"><span>{t("العدد")}{p.unit ? ` (${p.unit})` : ""}</span>
              <input name="qty" type="number" inputMode="numeric" required value={qty || ""} min={effectiveMinQty} max={maxAllowedQty} onChange={(e) => setQty(Number(e.target.value))} />
            </label> : <input type="hidden" name="qty" value="1" />}
            <div className="mg-pill"><span>{t("الإجمالي")}</span><output dir="ltr" style={{ textAlign: "start" }}>{showTotal(unit * safeQty)}</output></div>
            {p.deliveryType === "stock_codes" || instantPurchase
              ? <input type="hidden" name="target" value="digital_code" />
              : displayFields.length === 0
                ? <label className="mg-pill wide"><span>{p.targetLabel}</span>
                    <input name="target" required dir="ltr" maxLength={64} autoComplete="off" placeholder={p.targetLabel} />
                  </label>
                : null}
            {displayFields.map((field) => (
              <label className="mg-pill wide" key={field.key}>
                <span>{field.label}{field.help ? ` · ${field.help}` : ""}</span>
                <input
                  name={`field_${field.key}`}
                  type={field.type}
                  required={field.required}
                  pattern={field.pattern}
                  minLength={field.minLength}
                  maxLength={field.maxLength ?? 256}
                  dir={field.type === "number" || field.type === "tel" || field.type === "email" ? "ltr" : undefined}
                  autoComplete={field.type === "password" ? "new-password" : "off"}
                  placeholder={field.placeholder}
                  value={fieldValues[field.key] ?? ""}
                  onChange={(event) => setFieldValues((values) => ({ ...values, [field.key]: event.target.value }))}
                />
              </label>
            ))}
          </div>

          {p.deliveryType === "stock_codes" && <p className="mg-note">{t("سيتم تسليم الكود الرقمي تلقائياً في تفاصيل الطلب بعد إتمام الشراء.")}</p>}
          {state?.error && <p role="alert" className="mg-msg err">{state.error}</p>}
          {reviewPhase !== "idle" && (
            <div className="mg-review" role="region" aria-label={t("مراجعة الطلب")}>
              <b>{t("مراجعة قبل التأكيد")}</b>
              <div><span>{p.name}</span><strong dir="ltr">{show(unit * safeQty)}</strong></div>
              {displayFields.map((field) => fieldValues[field.key] ? (
                <div key={field.key}><span>{field.label}</span><strong dir="ltr">{field.type === "password" ? "••••••••" : fieldValues[field.key]}</strong></div>
              ) : null)}
              {(showQuantity || fixedPackage) && <div><span>{fixedPackage ? "الباقة" : t("الكمية")}</span><strong>{fixedPackage ? (p.variants.find(v=>v.id===variantId)?.name || "—") : qty}</strong></div>}
            </div>
          )}

          <div className="mg-actions">
            {loggedIn
              ? reviewPhase === "idle"
                ? <button type="button" className="btn-buy" onClick={beginReview} disabled={!canCheckout}>{t("شراء")}</button>
                : reviewPhase === "countdown"
                  ? <button type="button" className="btn-buy" disabled>{t("تأكيد الشراء خلال")} {countdown}</button>
                  : <button type="submit" className="btn-buy" disabled={pending || !canCheckout}>{pending ? t("جارٍ الإرسال…") : t("تأكيد الشراء")}</button>
              : <Link href={`/login?next=/products/${p.id}`} className="btn-buy">{t("سجّل الدخول للشراء")}</Link>}
            <button type="button" className="btn-cancel" onClick={reviewPhase === "idle" ? onClose : cancelReview}>{t("الغاء")}</button>
          </div>
        </form>
        <p className="mg-note">{t("السعر النهائي يُحسب عند تأكيد الطلب (قد يتضمن خصم VIP وسعر الصرف المعتمد).")}</p>
        <button type="button" className="mg-close" onClick={onClose} aria-label={t("إغلاق")}><Icon name="close" size={16} /></button>
      </div>
    </div>
  );
}
