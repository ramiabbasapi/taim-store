"use client";
import Image from "next/image";
import { useCallback, useState } from "react";
import { BuyModal } from "@/components/shop/BuyModal";
import type { ShopCurrency, ShopProduct } from "@/components/shop/types";
import { fmtSyp, fmtUsd } from "@/components/shop/format";

/** أيقونات المنتجات (شريط أفقي أو شبكة). الضغط على أي أيقونة يفتح نافذة الشراء بدل صفحة منفصلة. */
export function ProductShelf({ products, currencies, rate, loggedIn, currency = "USD", favorites = [], layout = "grid" }: { products: ShopProduct[]; currencies: ShopCurrency[]; rate: number; loggedIn: boolean; currency?: "USD" | "SYP"; favorites?: number[]; layout?: "grid" | "rail" }) {
  const [sel, setSel] = useState<ShopProduct | null>(null);
  const close = useCallback(() => setSel(null), []);
  return <>
    <div className={layout === "rail" ? "rail" : "app-grid"}>
      {products.map((p) => (
        <button type="button" key={p.id} className="app-tile" onClick={() => setSel(p)} aria-label={p.name}>
          <span className="app-ic" style={{ background: `linear-gradient(135deg, ${p.c1}, ${p.c2})` }}>
            {p.image ? <Image src={p.image} alt="" fill unoptimized sizes="(max-width:640px) 30vw, 160px" /> : <span className="app-emoji" aria-hidden="true">{p.emoji}</span>}
            <span className="app-type">{p.purchaseKind === "topup" ? "شحن" : p.purchaseKind === "card" ? "بطاقة" : "رقمي"}</span>
            <span className="app-status">{p.deliveryType === "manual" ? "تنفيذ يدوي" : p.deliveryType === "api" ? "مزود موصول" : p.deliveryType === "stock_codes" ? "تسليم رقمي" : "خدمة مخصصة"}</span>
          </span>
          <span className="app-name">{p.name}</span>
          <span className="app-price" dir="ltr">
            {p.variants.length ? "من " : ""}
            {currency === "SYP" && rate > 0 ? fmtSyp((p.variants.length ? Math.min(...p.variants.map((v) => v.price)) : p.unitPrice) * rate) : fmtUsd(p.variants.length ? Math.min(...p.variants.map((v) => v.price)) : p.unitPrice)}
          </span>
        </button>
      ))}
    </div>
    {sel && <BuyModal key={sel.id} product={sel} currencies={currencies} rate={rate} preferredCurrency={currency} loggedIn={loggedIn} favorite={favorites.includes(sel.id)} onClose={close} />}
  </>;
}
