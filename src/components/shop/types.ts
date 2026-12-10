export type ShopVariant = { id: number; name: string; price: number };
export type ShopCurrency = { code: "USD" | "SYP"; label: string };
export type PurchaseField = {
  key: string;
  label: string;
  type: "text" | "number" | "email" | "tel";
  required: boolean;
  placeholder?: string;
  pattern?: string;
  minLength?: number;
  maxLength?: number;
  help?: string;
};
export type ShopProduct = {
  id: number; name: string; image: string | null; unit: string; unitPrice: number; minQty: number; maxQty: number;
  targetLabel: string; deliveryType: "manual" | "api" | "stock_codes" | "staff";
  purchaseKind: "topup" | "card" | "digital";
  emoji: string; c1: string; c2: string; variants: ShopVariant[];
  requiredFields: PurchaseField[]; optionalFields: PurchaseField[];
};
