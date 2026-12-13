"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase/admin";

export async function addDigitalCodes(formData: FormData) {
  const { sb } = await requirePermission("products.manage");
  const option = String(formData.get("stock_option") || "");
  const match = /^([1-9]\d*):(0|[1-9]\d*)$/.exec(option);
  if (!match) throw new Error("اختر منتجاً صالحاً");

  const productId = Number(match[1]);
  const parsedVariantId = Number(match[2]);
  if (!Number.isSafeInteger(productId) || !Number.isSafeInteger(parsedVariantId)) {
    throw new Error("معرّف المنتج أو الباقة غير صالح");
  }
  const variantId = parsedVariantId || null;
  const raw = String(formData.get("codes") || "");
  const codes = raw.split(/\r?\n/).map((code) => code.trim()).filter(Boolean);
  if (codes.length < 1 || codes.length > 500 || raw.length > 260_000) {
    throw new Error("أدخل من كود واحد إلى 500 كود في الدفعة");
  }
  if (codes.some((code) => code.length < 4 || code.length > 500 || /[\u0000-\u001f\u007f]/.test(code))) {
    throw new Error("كل كود يجب أن يكون من 4 إلى 500 حرف دون محارف تحكم");
  }
  if (new Set(codes).size !== codes.length) throw new Error("تحتوي الدفعة على أكواد مكررة");

  const { data: product, error: productError } = await sb.from("products")
    .select("id,delivery_type").eq("id", productId).single();
  if (productError || !product || product.delivery_type !== "stock_codes") {
    throw new Error("المنتج غير موجود أو ليس من نوع الأكواد الرقمية");
  }

  const { data: variants, error: variantsError } = await sb.from("product_variants")
    .select("id").eq("product_id", productId);
  if (variantsError) throw new Error(`تعذر التحقق من باقات المنتج: ${variantsError.message}`);
  if (variants?.length && (!variantId || !variants.some((variant) => variant.id === variantId))) {
    throw new Error("اختر باقة صالحة لهذا المنتج");
  }
  if (!variants?.length && variantId) throw new Error("هذا المنتج لا يملك باقات");

  const admin = supabaseAdmin();
  const { error } = await admin.from("digital_codes").insert(codes.map((code_value) => ({
    product_id: productId,
    variant_id: variantId,
    code_value,
    code_fingerprint: createHash("sha256").update(code_value).digest("hex"),
  })));
  if (error) {
    if (error.code === "23505") throw new Error("يوجد كود مكرر مسبقاً لهذا المنتج؛ لم تُضف أي أكواد من هذه الدفعة");
    throw new Error(`تعذر حفظ الأكواد: ${error.message}`);
  }

  revalidatePath("/admin/stock-codes");
  revalidatePath("/admin/products");
}
