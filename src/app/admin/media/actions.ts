"use server";

import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth";

const PERMISSION_BY_FOLDER: Record<string, string> = {
  products: "products.manage",
  categories: "products.manage",
  banners: "cms.manage",
  "payment-methods": "payments.review",
  brand: "settings.manage",
};

export async function deleteManagedMedia(formData: FormData) {
  const path = String(formData.get("path") || "");
  const match = /^media\/(products|categories|banners|payment-methods|brand)\/([a-f0-9-]{36})\.(jpg|png|webp)$/i.exec(path);
  if (!match) throw new Error("مسار الصورة غير صالح أو لا ينتمي إلى مكتبة الوسائط");

  const folder = match[1];
  const { sb } = await requirePermission(PERMISSION_BY_FOLDER[folder]);
  const { data: publicData } = sb.storage.from("product-images").getPublicUrl(path);
  const url = publicData.publicUrl;

  const references = await Promise.all([
    sb.from("products").select("id").eq("image_url", url).limit(1),
    sb.from("categories").select("id").eq("image_url", url).limit(1),
    sb.from("banners").select("id").eq("image_url", url).limit(1),
    sb.from("topup_methods").select("id").eq("image_url", url).limit(1),
    sb.from("settings").select("key").eq("value", url).limit(1),
  ]);
  if (references.some((result) => result.error)) {
    throw new Error("تعذر التأكد من أن الصورة غير مستخدمة؛ لم يتم حذفها.");
  }
  if (references.some((result) => (result.data || []).length > 0)) {
    throw new Error("هذه الصورة مرتبطة بعنصر في المتجر. غيّر الصورة من العنصر أولاً ثم أعد محاولة الحذف.");
  }

  const { error } = await sb.storage.from("product-images").remove([path]);
  if (error) throw new Error("تعذر حذف الصورة من التخزين.");
  revalidatePath("/admin/media");
}
