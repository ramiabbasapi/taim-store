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

export async function reviewOrder(formData: FormData) {
  const { sb } = await requirePermission("orders.manage");
  const id = Number(formData.get("id"));
  const status = String(formData.get("status") || "");
  const message = String(formData.get("message") || "").trim().slice(0, 2000);
  const note = String(formData.get("note") || "").trim().slice(0, 1000);
  if (!Number.isSafeInteger(id) || id < 1) throw new Error("رقم الطلب غير صالح");
  if (!["processing", "completed", "rejected"].includes(status)) throw new Error("حالة الطلب غير صالحة");
  if (["completed", "rejected"].includes(status) && message.length < 2) {
    throw new Error("اكتب رسالة للعميل أو فعّل الرسالة التلقائية في إعدادات المنتج");
  }
  const { error } = await sb.rpc("admin_review_order", {
    p_order: id, p_status: status, p_message: message || null, p_note: note || null,
  });
  if (error) {
    const m = error.message || "";
    if (m.includes("CUSTOMER_MESSAGE_REQUIRED")) throw new Error("هذا المنتج مضبوط على الرسالة اليدوية؛ اكتب رسالة العميل.");
    if (m.includes("API_RESULT_MUST_COME_FROM_PROVIDER")) throw new Error("لا يمكن إعلان نجاح طلب API يدوياً؛ يجب أن تأتي النتيجة من المزود.");
    if (m.includes("API_ORDER_STATUS_IS_WORKER_MANAGED")) throw new Error("حالة طلب API تُحدّث من المزود تلقائياً.");
    throw new Error("تعذر تحديث الطلب. تحقق من حالته وصلاحياتك.");
  }
  revalidatePath("/admin/orders");
  revalidatePath("/account/orders");
  revalidatePath(`/account/orders/${id}`);
  revalidatePath("/admin/dashboard");
}

export async function sendOrderMessage(formData: FormData) {
  const { sb } = await requirePermission("orders.manage");
  const id = Number(formData.get("id"));
  const message = String(formData.get("message") || "").trim().slice(0, 2000);
  if (!Number.isSafeInteger(id) || id < 1) throw new Error("رقم الطلب غير صالح");
  if (message.length < 2) throw new Error("اكتب رسالة للعميل");
  const { error } = await sb.rpc("admin_send_order_message", { p_order: id, p_message: message });
  if (error) throw new Error("تعذر إرسال الرسالة. تأكد أن الطلب وصل إلى نتيجة نهائية.");
  revalidatePath("/admin/orders");
  revalidatePath("/account/orders");
  revalidatePath(`/account/orders/${id}`);
}
