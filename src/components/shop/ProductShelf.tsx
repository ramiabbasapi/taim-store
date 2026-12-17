"use client";
import Image from "next/image";
import { useCallback, useState } from "react";
import { BuyModal } from "@/components/shop/BuyModal";
import type { ShopCurrency, ShopProduct } from "@/components/shop/types";
import { fmtCurrency } from "@/components/shop/format";

/** أيقونات المنتجات (شريط أفقي أو شبكة). الضغط على أي أيقونة يفتح نافذة الشراء بدل صفحة منفصلة. */
export function ProductShelf({ products, currencies, rate, loggedIn, currency = "USD", favorites = [], layout = "grid" }: { products: ShopProduct[]; currencies: ShopCurrency[]; rate: number; loggedIn: boolean; currency?: "USD" | "SYP"; favorites?: number[]; layout?: "grid" | "rail" }) {
  const [sel, setSel] = useState<ShopProduct | null>(null);
  const close = useCallback(() => setSel(null), []);
  return <>
    <div className={layout === "rail" ? "rail" : "app-grid"}>
      {products.map((p) => (
        <button type="button" key={p.id} className="app-tile" onClick={() => p.isAvailable && setSel(p)} aria-label={p.name} disabled={!p.isAvailable} aria-disabled={!p.isAvailable}>
          <span className="app-ic" style={{ background: `linear-gradient(135deg, ${p.c1}, ${p.c2})` }}>
            {p.image ? <Image src={p.image} alt="" fill unoptimized sizes="(max-width:640px) 30vw, 160px" /> : <span className="app-emoji" aria-hidden="true">{p.emoji}</span>}
            <span className="app-type">{p.purchaseKind === "topup" ? "شحن" : p.purchaseKind === "card" ? "بطاقة" : "رقمي"}</span>
            {!p.isAvailable && <span style={{ position: "absolute", zIndex: 5, top: "42%", left: "-18%", width: "136%", transform: "rotate(-35deg)", background: "rgba(185, 28, 28, 0.94)", color: "#fff", textAlign: "center", fontWeight: 800, fontSize: 12, padding: "7px 0", letterSpacing: "0.02em", boxShadow: "0 2px 12px rgba(0,0,0,.4)", pointerEvents: "none" }}>غير متوفر</span>}
            <span className="app-status">{p.deliveryType === "api" ? "تنفيذ آلي عبر المزود" : p.deliveryType === "stock_codes" ? "تسليم فوري" : "تنفيذ يدوي"}</span>
          </span>
          <span className="app-name">{p.name}</span>
          <span className="app-price" dir="ltr">
            {p.variants.length ? "من " : ""}
            {fmtCurrency(p.variants.length ? Math.min(...p.variants.map((v) => v.price)) : p.unitPrice, currency, rate)}
          </span>
        </button>
      ))}
    </div>
    {sel && <BuyModal key={sel.id} product={sel} currencies={currencies} rate={rate} preferredCurrency={currency} loggedIn={loggedIn} favorite={favorites.includes(sel.id)} onClose={close} />}
  </>;
}
