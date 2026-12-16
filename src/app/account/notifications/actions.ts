"use server";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";

export async function markRead(formData: FormData) {
  const { sb } = await requireUser();
  const id = Number(formData.get("id"));
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error("إشعار غير صالح");
  const { error } = await sb.rpc("mark_notification_read", { p_id: id });
  if (error) throw new Error("تعذر تحديث حالة الإشعار");
  revalidatePath("/account/notifications");
  revalidatePath("/");
}

export async function markAllRead() {
  const { sb } = await requireUser();
  const { error } = await sb.rpc("mark_all_notifications_read");
  if (error) throw new Error("تعذر تحديد الإشعارات كمقروءة");
  revalidatePath("/account/notifications");
  revalidatePath("/");
}
