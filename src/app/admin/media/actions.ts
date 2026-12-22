"use server";

import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase/admin";

const PERMISSION_BY_FOLDER: Record<string, string> = {
  products: "catalog.manage",
  categories: "catalog.manage",
  banners: "content.manage",
  "payment-methods": "finance.manage",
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

  let isReferenced = false;
  if (folder === "products") {
    const { data, error } = await sb.from("products").select("id").eq("image_url", url).limit(1);
    if (error) throw new Error("تعذر التأكد من ارتباط الصورة بالمنتجات؛ لم يتم حذفها.");
    isReferenced = Boolean(data?.length);
  } else if (folder === "categories") {
    const { data, error } = await sb.from("categories").select("id").eq("image_url", url).limit(1);
    if (error) throw new Error("تعذر التأكد من ارتباط الصورة بالأقسام؛ لم يتم حذفها.");
    isReferenced = Boolean(data?.length);
  } else if (folder === "banners") {
    const { data, error } = await sb.from("banners").select("id").eq("image_url", url).limit(1);
    if (error) throw new Error("تعذر التأكد من ارتباط الصورة بالبنرات؛ لم يتم حذفها.");
    isReferenced = Boolean(data?.length);
  } else if (folder === "payment-methods") {
    const { data, error } = await sb.from("topup_methods").select("id").eq("image_url", url).limit(1);
    if (error) throw new Error("تعذر التأكد من ارتباط الصورة بوسائل الإيداع؛ لم يتم حذفها.");
    isReferenced = Boolean(data?.length);
  } else {
    const { data, error } = await sb.from("settings").select("key").eq("value", url).limit(1);
    if (error) throw new Error("تعذر التأكد من ارتباط الصورة بإعدادات الهوية؛ لم يتم حذفها.");
    isReferenced = Boolean(data?.length);
  }
  if (!isReferenced) {
    const { data, error } = await supabaseAdmin().from("provider_products").select("id").eq("raw_meta->>taim_image_url", url).limit(1);
    if (error) throw new Error("تعذر التأكد من ارتباط الصورة بمنتجات ASWAD؛ لم يتم حذفها.");
    isReferenced = Boolean(data?.length);
  }
  if (isReferenced) {
    throw new Error("هذه الصورة مرتبطة بعنصر في المتجر. غيّر الصورة من العنصر أولاً ثم أعد محاولة الحذف.");
  }

  const { error } = await sb.storage.from("product-images").remove([path]);
  if (error) throw new Error("تعذر حذف الصورة من التخزين.");
  revalidatePath("/admin/media");
}
