"use server";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth";
import { uploadPublicMedia, rollbackPublicMedia } from "@/lib/admin-media";

export async function saveCategory(formData: FormData) {
  const { sb } = await requirePermission("catalog.manage");
  const id = Number(formData.get("id") || 0);
  const parent = String(formData.get("parent_id") || "");
  const title = String(formData.get("title") || "").trim().slice(0, 100);
  if (title.length < 2) throw new Error("اسم القسم مطلوب");

  const row = {
    title,
    name: title,
    title_en: String(formData.get("title_en") || "").trim().slice(0, 100),
    parent_id: parent ? Number(parent) : null,
    emoji: String(formData.get("emoji") || "🎮").slice(0, 8),
    description_ar: String(formData.get("description_ar") || "").slice(0, 1000),
    description_en: String(formData.get("description_en") || "").slice(0, 1000),
    sort: Number(formData.get("sort") || 0),
    active: formData.get("active") === "on",
  };

  const currentImageUrl = String(formData.get("image_url") || "").trim().slice(0, 500);
  if (currentImageUrl && !/^https:\/\//i.test(currentImageUrl)) {
    throw new Error("رابط الصورة يجب أن يبدأ بـ HTTPS");
  }

  const imageFile = formData.get("image");
  const uploaded = imageFile instanceof File && imageFile.size > 0
    ? await uploadPublicMedia(sb, imageFile, "categories")
    : null;

  const save = (values: Record<string, unknown>) => id
    ? sb.from("categories").update(values).eq("id", id)
    : sb.from("categories").insert(values);

  const result = await save({
    ...row,
    image_url: uploaded?.publicUrl || currentImageUrl || null,
  });

  if (result.error?.code === "42703") {
    await rollbackPublicMedia(sb, uploaded?.path || null);
    throw new Error(
      "قاعدة البيانات لا تحتوي عمود image_url للأقسام؛ لم يتم حفظ الصورة. يلزم تجهيز العمود قبل تفعيل صور الأقسام.",
    );
  }
  if (result.error) {
    await rollbackPublicMedia(sb, uploaded?.path || null);
    throw new Error(result.error.message);
  }

  revalidatePath("/admin/categories");
  revalidatePath("/products");
  revalidatePath("/");
}

export async function disableCategory(formData: FormData) {
  const { sb } = await requirePermission("catalog.manage");
  const id = Number(formData.get("id"));
  const { error } = await sb.from("categories").update({ active: false }).eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/admin/categories");
  revalidatePath("/products");
}
