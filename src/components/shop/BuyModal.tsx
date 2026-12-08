"use client";
import Link from "next/link";
import { useActionState, useEffect, useMemo, useState } from "react";
import { placeOrder } from "@/app/products/actions";
import { Icon } from "@/components/icons";
import { fmtSyp, fmtUsd } from "@/components/shop/format";
import { uuid } from "@/components/shop/uuid";
import type { ShopCurrency, ShopProduct } from "@/components/shop/types";


/**
 * نافذة الشراء. السعر المعروض هنا للعرض فقط: الخادم (place_order_v3) يعيد حسابه من قاعدة البيانات
 * بما فيه خصم VIP وسعر الصرف، ولا يثق بأي رقم يأتي من المتصفح.
 */
export function BuyModal({ product: p, currencies, rate, loggedIn, onClose }: { product: ShopProduct; currencies: ShopCurrency[]; rate: number; loggedIn: boolean; onClose: () => void }) {
  const [state, run, pending] = useActionState(placeOrder, undefined);
  const idem = useMemo(uuid, []);
  const allowed = currencies.filter((c) => c.code === "USD" || rate > 0);
  const [currency, setCurrency] = useState<"USD" | "SYP">(allowed.some((c) => c.code === "SYP") ? "SYP" : "USD");
  const hasVariants = p.variants.length > 0;
  const [variantId, setVariantId] = useState<number | "">(p.variants[0]?.id ?? "");
  const [qty, setQty] = useState<number>(hasVariants ? 1 : p.minQty);

  useEffect(() => {
    document.body.classList.add("modal-open");
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", esc);
    return () => { document.body.classList.remove("modal-open"); window.removeEventListener("keydown", esc); };
  }, [onClose]);

  const unit = hasVariants ? (p.variants.find((v) => v.id === variantId)?.price ?? 0) : p.unitPrice;
  const safeQty = Number.isFinite(qty) && qty > 0 ? qty : 0;
  const show = (usd: number) => (currency === "SYP" ? fmtSyp(usd * rate) : fmtUsd(usd));

  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal-glass" role="dialog" aria-modal="true" aria-label={p.name} onClick={(e) => e.stopPropagation()}>
        <div className="mg-head"><h3>{p.name}</h3><span className="price-pill">{show(unit)}</span></div>

        <form action={run}>
          <input type="hidden" name="product" value={p.id} />
          <input type="hidden" name="idem" value={idem} />
          <input type="hidden" name="currency" value={currency} />
          <input type="hidden" name="variant" value={variantId} />

          {allowed.length > 1 && (
            <div className="mg-chips" role="group" aria-label="العملة">
              {allowed.map((c) => <button type="button" key={c.code} className="mg-chip" aria-pressed={currency === c.code} onClick={() => setCurrency(c.code)}>{c.code === "SYP" ? "ل.س" : "$ دولار"}</button>)}
            </div>
          )}
          {hasVariants && (
            <div className="mg-chips" role="group" aria-label="الباقة">
              {p.variants.map((v) => <button type="button" key={v.id} className="mg-chip" aria-pressed={variantId === v.id} onClick={() => setVariantId(v.id)}>{v.name} · {show(v.price)}</button>)}
            </div>
          )}

          <div className="mg-grid">
            <label className="mg-pill"><span>العدد{p.unit ? ` (${p.unit})` : ""}</span>
              <input name="qty" type="number" inputMode="numeric" required value={qty || ""} min={hasVariants ? 1 : p.minQty} max={hasVariants ? 100 : p.maxQty} onChange={(e) => setQty(Number(e.target.value))} />
            </label>
            <div className="mg-pill"><span>الإجمالي</span><output dir="ltr" style={{ textAlign: "start" }}>{show(unit * safeQty)}</output></div>
            <label className="mg-pill wide"><span>{p.targetLabel}</span>
              <input name="target" required dir="ltr" maxLength={64} autoComplete="off" autoFocus placeholder={p.targetLabel} />
            </label>
          </div>

          {state?.error && <p role="alert" className="mg-msg err">{state.error}</p>}

          <div className="mg-actions">
            {loggedIn
              ? <button className="btn-buy" disabled={pending}>{pending ? "جارٍ الإرسال…" : "شراء"}</button>
              : <Link href={`/login?next=/products/${p.id}`} className="btn-buy">سجّل الدخول للشراء</Link>}
            <button type="button" className="btn-cancel" onClick={onClose}>الغاء</button>
          </div>
        </form>
        <p className="mg-note">السعر النهائي يُحسب عند تأكيد الطلب (قد يتضمن خصم VIP وسعر الصرف المعتمد).</p>
        <button type="button" className="mg-close" onClick={onClose} aria-label="إغلاق"><Icon name="close" size={16} /></button>
      </div>
    </div>
  );
}
