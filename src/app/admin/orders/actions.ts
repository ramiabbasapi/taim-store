"use server";

import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth";

export async function refundOrder(formData: FormData) {
  const { sb } = await requirePermission("orders.refund");
  const id = Number(formData.get("id"));
  const note = String(formData.get("note") || "").trim().slice(0, 500);
  if (!Number.isSafeInteger(id) || id < 1) throw new Error("رقم الطلب غير صالح");

  const { error } = await sb.rpc("refund_order", { p_order: id, p_note: note || null });
  if (error) {
    if (error.message.includes("ALREADY_COMPLETED")) throw new Error("لا يمكن استرداد طلب مكتمل");
    if (error.message.includes("ALREADY_REFUNDED")) throw new Error("سبق استرداد هذا الطلب");
    if (error.message.includes("ORDER_NOT_REFUNDABLE")) throw new Error("لا يمكن استرداد الطلب قبل فشله أو رفضه");
    if (error.message.includes("PROVIDER_RESULT_UNCONFIRMED")) throw new Error("يجب التحقق من نتيجة مزود الخدمة قبل الاسترداد");
    throw new Error("تعذر تنفيذ الاسترداد؛ تحقق من حالة الطلب");
  }
  revalidatePath("/admin/orders");
  revalidatePath("/admin/dashboard");
}

export async function completeManualOrder(formData: FormData) {
  const { sb } = await requirePermission("orders.manage");
  const id = Number(formData.get("id"));
  const note = String(formData.get("note") || "").trim().slice(0, 1000);
  if (!Number.isSafeInteger(id) || id < 1) throw new Error("رقم الطلب غير صالح");
  if (note.length < 8) throw new Error("أدخل ملاحظة توثّق التنفيذ الفعلي (8 أحرف على الأقل)");

  const { error } = await sb.rpc("admin_complete_manual_order", { p_order: id, p_note: note });
  if (error) throw new Error("تعذر تأكيد التنفيذ. تحقق من صلاحيتك وحالة الطلب ونوع تنفيذه.");
  revalidatePath("/admin/orders");
  revalidatePath("/admin/dashboard");
}
