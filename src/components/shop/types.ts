export type ShopVariant = { id: number; name: string; price: number };
export type ShopCurrency = { code: "USD" | "SYP"; label: string };
export type PurchaseField = {
  key: string;
  label: string;
  type: "text" | "number" | "email" | "tel" | "password";
  required: boolean;
  placeholder?: string;
  pattern?: string;
  minLength?: number;
  maxLength?: number;
  help?: string;
};
export type ShopProduct = {
  id: number; name: string; image: string | null; unit: string; unitPrice: number; minQty: number; maxQty: number; isAvailable: boolean;
  targetLabel: string; deliveryType: "manual" | "stock_codes" | "api";
  purchaseKind: "topup" | "card" | "digital";
  purchaseModel: "fixed_packages_with_id" | "instant_purchase" | "manual_quantity_with_id" | "custom_fields";
  emoji: string; c1: string; c2: string; variants: ShopVariant[];
  requiredFields: PurchaseField[]; optionalFields: PurchaseField[];
};
