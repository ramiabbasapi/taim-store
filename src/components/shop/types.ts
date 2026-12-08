export type ShopVariant = { id: number; name: string; price: number };
export type ShopCurrency = { code: "USD" | "SYP"; label: string };
export type ShopProduct = {
  id: number; name: string; image: string | null; unit: string; unitPrice: number; minQty: number; maxQty: number;
  targetLabel: string; deliveryType: "manual" | "api" | "stock_codes" | "staff";
  purchaseKind: "topup" | "card" | "digital";
  emoji: string; c1: string; c2: string; variants: ShopVariant[];
};
