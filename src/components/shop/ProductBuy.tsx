"use client";
import { useCallback, useState } from "react";
import { BuyModal } from "@/components/shop/BuyModal";
import { useT } from "@/components/I18n";
import type { ShopCurrency, ShopProduct } from "@/components/shop/types";

/** زر الشراء في صفحة المنتج. لا تُفتح نافذة الشراء إلا بعد اختيار العميل ذلك. */
export function ProductBuy({ product, currencies, rate, loggedIn, preferredCurrency = "USD", favorite = false }: { product: ShopProduct; currencies: ShopCurrency[]; rate: number; loggedIn: boolean; preferredCurrency?: "USD" | "SYP"; favorite?: boolean }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return <>
    <button type="button" className="btn-solid" onClick={() => setOpen(true)}>{t("اشترِ الآن")}</button>
    {open && <BuyModal product={product} currencies={currencies} rate={rate} loggedIn={loggedIn} preferredCurrency={preferredCurrency} favorite={favorite} onClose={close} />}
  </>;
}
