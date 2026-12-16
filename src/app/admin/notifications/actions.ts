"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requirePermission } from "@/lib/auth";

export async function sendNotification(formData: FormData) {
  const { sb } = await requirePermission("notifications.manage");
  const sendToAll = formData.get("send_to_all") === "on";
  const userIds = [...new Set(formData.getAll("user_ids").map((value) => String(value).trim()).filter((value) => /^[0-9a-f-]{36}$/i.test(value)))];
  const titleAr = String(formData.get("title_ar") || "").trim();
  const titleEn = String(formData.get("title_en") || "").trim();
  const bodyAr = String(formData.get("body_ar") || "").trim();
  const bodyEn = String(formData.get("body_en") || "").trim();
  const link = String(formData.get("link") || "").trim() || null;

  if (titleAr.length < 2 || titleAr.length > 160) throw new Error("عنوان الإشعار العربي مطلوب (2 إلى 160 حرفاً).");
  if (bodyAr.length < 2 || bodyAr.length > 3000) throw new Error("نص الإشعار العربي مطلوب (2 إلى 3000 حرف).");
  if (titleEn.length > 160 || bodyEn.length > 3000) throw new Error("النص الإنجليزي أطول من الحد المسموح.");
  if (!sendToAll && (userIds.length < 1 || userIds.length > 100)) throw new Error("اختر مستخدماً واحداً على الأقل، وبحد أقصى 100 مستخدم، أو فعّل الإرسال للجميع.");
  if (link && (!link.startsWith("/") || link.startsWith("//"))) throw new Error("الرابط يجب أن يكون مساراً داخلياً آمناً يبدأ بـ /.");

  const { data, error } = await sb.rpc("admin_send_notification", {
    p_user_ids: userIds,
    p_send_to_all: sendToAll,
    p_title_ar: titleAr,
    p_title_en: titleEn,
    p_body_ar: bodyAr,
    p_body_en: bodyEn,
    p_link: link,
  });
  if (error) {
    if (error.message.includes("FORBIDDEN")) throw new Error("ليس لديك صلاحية إرسال الإشعارات.");
    throw new Error("تعذر إرسال الإشعار. لم يتم تأكيد الإرسال؛ راجع البيانات وحاول مجدداً.");
  }
  const count = Number((data as { recipient_count?: number } | null)?.recipient_count ?? 0);
  revalidatePath("/admin/notifications");
  revalidatePath("/account/notifications");
  revalidatePath("/");
  redirect(`/admin/notifications?sent=${count}`);
}
