"use client";
import Link from "next/link";
import { useActionState, useMemo, useRef, useState, useTransition } from "react";
import { placeOrder } from "@/app/products/actions";
import { toggleFavorite } from "@/app/products/favorite-actions";
import { useT } from "@/components/I18n";
import { Icon } from "@/components/icons";
import { fmtSyp, fmtUsd } from "@/components/shop/format";
import { uuid } from "@/components/shop/uuid";
import { useDialogA11y } from "@/components/useDialogA11y";
import type { ShopCurrency, ShopProduct } from "@/components/shop/types";


/**
 * نافذة الشراء. السعر المعروض هنا للعرض فقط: الخادم (place_order_v3) يعيد حسابه من قاعدة البيانات
 * بما فيه خصم VIP وسعر الصرف، ولا يثق بأي رقم يأتي من المتصفح.
 */
export function BuyModal({ product: p, currencies, rate, loggedIn, favorite = false, onClose }: { product: ShopProduct; currencies: ShopCurrency[]; rate: number; loggedIn: boolean; favorite?: boolean; onClose: () => void }) {
  const t = useT();
  const [state, run, pending] = useActionState(placeOrder, undefined);
  const dialogRef = useRef<HTMLDivElement>(null);
  const [fav, setFav] = useState(favorite);
  const [, startFav] = useTransition();
  const heart = () => { if (!loggedIn) return; const next = !fav; setFav(next); startFav(async () => { const r = await toggleFavorite(p.id); if (!r.ok) setFav(!next); else if (r.on !== undefined) setFav(r.on); }); };
  const idem = useMemo(uuid, []);
  const allowed = currencies.filter((c) => c.code === "USD" || rate > 0);
  const [currency, setCurrency] = useState<"USD" | "SYP">(allowed.some((c) => c.code === "SYP") ? "SYP" : "USD");
  const hasVariants = p.variants.length > 0;
  const maxQty = p.deliveryType === "stock_codes" ? Math.min(100, p.maxQty) : p.maxQty;
  const [variantId, setVariantId] = useState<number | "">(p.variants[0]?.id ?? "");
  const [qty, setQty] = useState<number>(hasVariants ? 1 : p.minQty);

  useDialogA11y(dialogRef, true, onClose);

  const unit = hasVariants ? (p.variants.find((v) => v.id === variantId)?.price ?? 0) : p.unitPrice;
  const safeQty = Number.isFinite(qty) && qty > 0 ? qty : 0;
  const show = (usd: number) => (currency === "SYP" ? fmtSyp(usd * rate, t("ل.س")) : fmtUsd(usd));
  const kindLabel = p.purchaseKind === "topup" ? "شحن حساب" : p.purchaseKind === "card" ? "بطاقة رقمية" : "خدمة رقمية";
  const kindHint = p.purchaseKind === "topup"
    ? "أدخل Player ID أو رقم الحساب، ثم اختر الكمية أو الباقة."
    : p.purchaseKind === "card"
      ? "اختر الفئة والكمية، وسيتم تسليم الكود الرقمي إلى طلبك."
      : "اختر الباقة والكمية المطلوبة، وأدخل بيانات التنفيذ إذا كانت مطلوبة.";

  return (
    <div className="modal-back" onClick={onClose}>
      <div ref={dialogRef} tabIndex={-1} className="modal-glass" role="dialog" aria-modal="true" aria-label={p.name} onClick={(e) => e.stopPropagation()}>
        <div className="mg-head"><div><span className="mg-kind">{kindLabel}</span><h3 style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 5 }}>{p.name}{loggedIn && <button type="button" onClick={heart} aria-pressed={fav} aria-label={t("المفضلة")} style={{ border: 0, background: "none", color: "inherit", cursor: "pointer", display: "grid", placeItems: "center", padding: 0 }}><Icon name="heart" size={22} fill={fav ? "currentColor" : "none"} /></button>}</h3></div><span className="price-pill">{show(unit)}</span></div>

        <form action={run}>
          <input type="hidden" name="product" value={p.id} />
          <input type="hidden" name="idem" value={idem} />
          <input type="hidden" name="currency" value={currency} />
          <input type="hidden" name="variant" value={variantId} />

          <p className="mg-kind-copy">{kindHint}</p>
          {allowed.length > 1 && (
            <div className="mg-chips" role="group" aria-label={t("العملة")}>
              {allowed.map((c) => <button type="button" key={c.code} className="mg-chip" aria-pressed={currency === c.code} onClick={() => setCurrency(c.code)}>{c.code === "SYP" ? t("ل.س") : t("$ دولار")}</button>)}
            </div>
          )}
          {hasVariants && (
            <div className="mg-chips" role="group" aria-label={t("الباقة")}>
              {p.variants.map((v) => <button type="button" key={v.id} className="mg-chip" aria-pressed={variantId === v.id} onClick={() => setVariantId(v.id)}>{v.name} · {show(v.price)}</button>)}
            </div>
          )}

          <div className="mg-grid">
            <label className="mg-pill"><span>{t("العدد")}{p.unit ? ` (${p.unit})` : ""}</span>
              <input name="qty" type="number" inputMode="numeric" required value={qty || ""} min={hasVariants ? 1 : p.minQty} max={hasVariants ? Math.min(100, maxQty) : maxQty} onChange={(e) => setQty(Number(e.target.value))} />
            </label>
            <div className="mg-pill"><span>{t("الإجمالي")}</span><output dir="ltr" style={{ textAlign: "start" }}>{show(unit * safeQty)}</output></div>
            {p.deliveryType === "stock_codes"
              ? <input type="hidden" name="target" value="digital_code" />
              : <label className="mg-pill wide"><span>{p.targetLabel}</span>
                  <input name="target" required dir="ltr" maxLength={64} autoComplete="off" autoFocus placeholder={p.targetLabel} />
                </label>}
          </div>

          {p.deliveryType === "stock_codes" && <p className="mg-note">{t("سيتم تسليم الكود الرقمي تلقائياً في تفاصيل الطلب بعد إتمام الشراء.")}</p>}
          {state?.error && <p role="alert" className="mg-msg err">{state.error}</p>}

          <div className="mg-actions">
            {loggedIn
              ? <button className="btn-buy" disabled={pending}>{pending ? t("جارٍ الإرسال…") : t("شراء")}</button>
              : <Link href={`/login?next=/products/${p.id}`} className="btn-buy">{t("سجّل الدخول للشراء")}</Link>}
            <button type="button" className="btn-cancel" onClick={onClose}>{t("الغاء")}</button>
          </div>
        </form>
        <p className="mg-note">{t("السعر النهائي يُحسب عند تأكيد الطلب (قد يتضمن خصم VIP وسعر الصرف المعتمد).")}</p>
        <button type="button" className="mg-close" onClick={onClose} aria-label={t("إغلاق")}><Icon name="close" size={16} /></button>
      </div>
    </div>
  );
}
