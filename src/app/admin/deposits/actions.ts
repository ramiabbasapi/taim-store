"use server";

import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth";

export async function reviewDeposit(formData: FormData) {
  const { sb } = await requirePermission("payments.review");
  const id = Number(formData.get("id"));
  const approve = formData.get("approve") === "true";
  const note = String(formData.get("note") ?? "").trim().slice(0, 500);
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error("رقم الإيداع غير صالح");
  const { error } = await sb.rpc("admin_review_topup_v2", { p_id: id, p_approve: approve, p_note: note });
  if (error) throw new Error(error.message === "NOT_PENDING" ? "تمت مراجعة هذا الطلب مسبقاً" : "تعذرت مراجعة الإيداع");
  revalidatePath("/admin/deposits");
  revalidatePath("/account/wallet");
}
