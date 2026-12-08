"use server";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth";

export async function reviewWithdrawal(formData: FormData) {
  const { sb } = await requirePermission("payments.review");
  const id = Number(formData.get("id"));
  const status = String(formData.get("status") || "");
  const note = String(formData.get("note") || "").trim().slice(0, 500);
  if (!Number.isSafeInteger(id) || id < 1 || !(status === "paid" || status === "rejected")) {
    throw new Error("بيانات المراجعة غير صالحة");
  }
  if (status === "paid" && note.length < 6) throw new Error("سجّل مرجع التحويل بعد التحقق منه (6 أحرف على الأقل)");

  const { error } = await sb.rpc("admin_review_withdrawal", { p_id: id, p_status: status, p_note: note });
  if (error) {
    if (error.message.includes("NOT_PENDING")) throw new Error("تمت مراجعة طلب السحب مسبقاً");
    if (error.message.includes("TRANSFER_REFERENCE_REQUIRED")) throw new Error("يلزم تسجيل مرجع التحويل بعد التحقق منه");
    throw new Error("تعذرت مراجعة طلب السحب");
  }
  revalidatePath("/admin/withdrawals");
  revalidatePath("/admin/users");
}
