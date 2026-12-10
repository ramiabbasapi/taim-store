"use server";

import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth";

export type GiftBalanceState = { error?: string; ok?: string } | undefined;

export async function giftUserBalance(_: GiftBalanceState, formData: FormData): Promise<GiftBalanceState> {
  const { sb } = await requirePermission("users.manage");
  const userId = String(formData.get("user_id") || "");
  const amountRaw = String(formData.get("amount_usd") || "").trim();
  const note = String(formData.get("note") || "").trim().slice(0, 500);
  const idempotencyKey = String(formData.get("idempotency_key") || "");

  if (!/^[0-9a-f-]{36}$/i.test(userId)) return { error: "معرّف المستخدم غير صالح." };
  if (!/^[0-9]+(?:\.[0-9]{1,2})?$/.test(amountRaw)) return { error: "أدخل مبلغاً بالدولار مع منزلتين عشريتين كحد أقصى." };
  const amount = Number(amountRaw);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000) return { error: "قيمة الهدية يجب أن تكون أكبر من صفر ولا تتجاوز 1,000,000 دولار." };
  if (!/^[0-9a-f-]{36}$/i.test(idempotencyKey)) return { error: "انتهت صلاحية النموذج. حدّث الصفحة وحاول مجدداً." };

  const { data, error } = await sb.rpc("admin_adjust_balance", {
    p_user: userId,
    p_amount: amount,
    p_note: note || "رصيد مُهدى من إدارة TAIM STORE",
    p_idempotency_key: idempotencyKey,
  });

  if (error) {
    const code = error.message.toUpperCase();
    if (code.includes("FORBIDDEN")) return { error: "ليس لديك صلاحية إهداء الرصيد." };
    if (code.includes("USER_NOT_FOUND")) return { error: "لم يتم العثور على المستخدم." };
    return { error: "تعذرت إضافة الهدية. لم يتم تأكيد أي تغيير؛ حاول مجدداً أو راجع سجل الإدارة." };
  }

  revalidatePath("/admin/users");
  revalidatePath("/account");
  revalidatePath("/account/wallet");
  const status = (data as { status?: string } | null)?.status;
  return status === "already_applied"
    ? { ok: "تم تسجيل هذه الهدية مسبقاً، ولم تتم إضافتها مرة ثانية." }
    : { ok: "تمت إضافة الهدية بالدولار وإشعار المستخدم بنجاح." };
}

export async function setUserState(formData: FormData) {
  const { sb } = await requirePermission("users.manage");
  const id = String(formData.get("user_id") || "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error("معرّف المستخدم غير صالح");
  const banned = formData.get("banned") === "on";
  const frozen = formData.get("frozen") === "on";
  const note = String(formData.get("note") || "").slice(0, 500);
  const { error } = await sb.rpc("admin_set_user_state", {
    p_user: id,
    p_banned: banned,
    p_frozen: frozen,
    p_note: note,
  });
  if (error) throw new Error(error.message);
  revalidatePath("/admin/users");
}
