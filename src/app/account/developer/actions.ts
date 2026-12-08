"use server";
import { createHash, randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase/admin";

export async function createMerchantKey(labelInput: string, wantOrders: boolean) {
  const { user } = await requireUser();
  const label = String(labelInput || "").trim().slice(0, 60);
  if (label.length < 2) throw new Error("اسم المفتاح يجب أن يكون حرفين على الأقل");
  const prefix = `taim_${randomBytes(6).toString("hex")}`;
  const secret = randomBytes(32).toString("base64url");
  const token = `${prefix}.${secret}`;
  const secret_hash = createHash("sha256").update(secret).digest("hex");
  const scopes = wantOrders ? ["catalog.read", "orders.read"] : ["catalog.read"];
  const admin = supabaseAdmin();
  const { error } = await admin.from("merchant_api_keys").insert({ user_id: user.id, label, key_prefix: prefix, secret_hash, scopes });
  if (error) throw new Error("تعذر إنشاء المفتاح. تأكد من تطبيق Migration 014 ثم حاول مجدداً");
  revalidatePath("/account/developer");
  return { token, prefix, scopes };
}

export async function revokeMerchantKey(id: string) {
  const { user } = await requireUser();
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error("معرّف المفتاح غير صالح");
  const admin = supabaseAdmin();
  const { error } = await admin.from("merchant_api_keys").update({ active: false }).eq("id", id).eq("user_id", user.id);
  if (error) throw new Error("تعذر إلغاء المفتاح");
  revalidatePath("/account/developer");
}
