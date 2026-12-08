"use server";

import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth";

export async function updateExchangeRate(formData: FormData) {
  const { sb } = await requirePermission("prices.manage");
  const raw = String(formData.get("rate") || "").trim();
  const rate = Number(raw);
  const note = String(formData.get("note") || "").trim().slice(0, 500);
  if (!Number.isFinite(rate) || rate <= 0 || rate > 1_000_000_000) {
    throw new Error("سعر الصرف غير صالح");
  }
  const { error } = await sb.rpc("admin_set_exchange_rate", { p_rate: rate, p_note: note });
  if (error) throw new Error(error.message);
  revalidatePath("/admin/pricing");
}

export async function updateVipLevel(formData: FormData) {
  const { sb } = await requirePermission("prices.manage");
  const level = Number(formData.get("level"));
  const discount = Number(formData.get("discount"));
  const spend = Number(formData.get("spend"));
  const enabled = formData.get("enabled") === "on";
  if (!Number.isInteger(level) || level < 1 || level > 6 ||
      !Number.isFinite(discount) || discount < 0 || discount > 100 ||
      !Number.isFinite(spend) || spend < 0) {
    throw new Error("إعدادات VIP غير صالحة");
  }
  const { error } = await sb.rpc("admin_save_vip_level", {
    p_level: level, p_discount: discount, p_spend: spend, p_enabled: enabled,
  });
  if (error) throw new Error(error.message);
  revalidatePath("/admin/pricing");
}

export async function updateCurrency(formData: FormData) {
  const { sb } = await requirePermission("prices.manage");
  const code = String(formData.get("code") || "");
  const enabled = formData.get("enabled") === "on";
  const makeDefault = formData.get("is_default") === "on";
  if (code !== "USD" && code !== "SYP") throw new Error("عملة غير مدعومة");
  if (makeDefault && !enabled) throw new Error("لا يمكن جعل عملة معطّلة افتراضية");
  const { error } = await sb.rpc("admin_set_currency", {
    p_code: code, p_enabled: enabled, p_default: makeDefault,
  });
  if (error) throw new Error(error.message);
  revalidatePath("/admin/pricing");
}
