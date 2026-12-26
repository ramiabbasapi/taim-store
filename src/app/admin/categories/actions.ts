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

export async function setCategoryActive(formData: FormData) {
  const { sb } = await requirePermission("catalog.manage");
  const id = Number(formData.get("id"));
  const active = String(formData.get("active")) === "true";
  if (!Number.isSafeInteger(id) || id < 1) throw new Error("معرّف القسم غير صالح");
  const { error } = await sb.from("categories").update({ active }).eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/admin/categories");
  revalidatePath("/products");
  revalidatePath("/");
}

/** Delete only empty categories; preserve products and child-category relationships. */
export async function deleteCategory(formData: FormData) {
  const { sb } = await requirePermission("catalog.manage");
  const id = Number(formData.get("id"));
  if (!Number.isSafeInteger(id) || id < 1) throw new Error("معرّف القسم غير صالح");

  const [children, products] = await Promise.all([
    sb.from("categories").select("id", { count: "exact", head: true }).eq("parent_id", id),
    sb.from("products").select("id", { count: "exact", head: true }).eq("category_id", id),
  ]);
  if (children.error) throw new Error("تعذر التحقق من الأقسام الفرعية: " + children.error.message);
  if (products.error) throw new Error("تعذر التحقق من منتجات القسم: " + products.error.message);
  if ((children.count ?? 0) > 0) throw new Error("لا يمكن حذف هذا القسم لأنه يحتوي على أقسام فرعية. احذف الأقسام الفرعية أو انقلها أولاً.");
  if ((products.count ?? 0) > 0) throw new Error("لا يمكن حذف هذا القسم لأنه يحتوي على منتجات. انقل المنتجات إلى قسم آخر أولاً.");

  const { error } = await sb.from("categories").delete().eq("id", id);
  if (error) throw new Error("تعذر حذف القسم: " + error.message);
  revalidatePath("/admin/categories");
  revalidatePath("/products");
  revalidatePath("/");
}


/** Hide or restore an ASWAD top-level category without changing the imported catalog. */
export async function setAswadCategoryVisibility(formData: FormData) {
  const { sb } = await requirePermission("catalog.manage");
  const id = Number(formData.get("id"));
  const hidden = String(formData.get("hidden")) === "true";
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error("معرّف قسم ASWAD غير صالح");

  const [{ data: snapshotRow, error: snapshotError }, { data: hiddenRow, error: hiddenError }] = await Promise.all([
    sb.from("settings").select("value").eq("key", "aswad_catalog").maybeSingle(),
    sb.from("settings").select("value").eq("key", "aswad_hidden_categories").maybeSingle(),
  ]);
  if (snapshotError || hiddenError) throw new Error("تعذر قراءة إعدادات كتالوج ASWAD");
  let snapshot: { categories?: Array<{ id: number; parentId: number | null }> };
  try { snapshot = JSON.parse(snapshotRow?.value || "{}"); } catch { throw new Error("بيانات كتالوج ASWAD غير صالحة"); }
  const category = snapshot.categories?.find(item => Number(item.id) === id);
  if (!category || category.parentId !== null) throw new Error("يمكن إخفاء الأقسام الرئيسية من هذه القائمة فقط");

  let ids: number[] = [];
  try {
    const parsed = JSON.parse(hiddenRow?.value || "[]");
    if (Array.isArray(parsed)) ids = parsed.map(Number).filter(Number.isSafeInteger);
  } catch { ids = []; }
  const next = new Set(ids);
  if (hidden) next.add(id); else next.delete(id);
  const { error } = await sb.from("settings").upsert({
    key: "aswad_hidden_categories",
    value: JSON.stringify([...next]),
  }, { onConflict: "key" });
  if (error) throw new Error("تعذر حفظ حالة قسم ASWAD: " + error.message);
  revalidatePath("/admin/categories");
  revalidatePath("/products");
  revalidatePath("/");
}


/** Persist a manual homepage order for native TAIM or ASWAD root categories. */
export async function saveHomeCategoryOrder(formData: FormData) {
  const { sb } = await requirePermission("catalog.manage");
  const source = String(formData.get("source") || "");
  if (source !== "taim" && source !== "aswad") throw new Error("مصدر الأقسام غير صالح");
  let ids: number[];
  try {
    const parsed = JSON.parse(String(formData.get("order") || "[]"));
    if (!Array.isArray(parsed) || parsed.length > 1000) throw new Error();
    ids = parsed.map(Number);
  } catch { throw new Error("ترتيب الأقسام غير صالح"); }
  if (ids.some(id => !Number.isSafeInteger(id) || id <= 0) || new Set(ids).size !== ids.length) {
    throw new Error("قائمة الأقسام تحتوي معرّفات غير صالحة أو مكررة");
  }

  let allowed = new Set<number>();
  if (source === "taim") {
    const { data, error } = await sb.from("categories").select("id").is("parent_id", null).eq("active", true);
    if (error) throw new Error("تعذر التحقق من أقسام TAIM: " + error.message);
    allowed = new Set((data || []).map(row => Number(row.id)));
  } else {
    const { data, error } = await sb.from("settings").select("value").eq("key", "aswad_catalog").maybeSingle();
    if (error) throw new Error("تعذر قراءة كتالوج ASWAD");
    let snapshot: { categories?: Array<{ id: number; parentId: number | null }> };
    try { snapshot = JSON.parse(data?.value || "{}"); } catch { throw new Error("بيانات كتالوج ASWAD غير صالحة"); }
    allowed = new Set((snapshot.categories || []).filter(c => c.parentId === null).map(c => Number(c.id)));
  }
  if (ids.some(id => !allowed.has(id))) throw new Error("لا يمكن ترتيب قسم غير موجود أو غير رئيسي");

  const { data: setting, error: readError } = await sb.from("settings").select("value").eq("key", "home_category_order").maybeSingle();
  if (readError) throw new Error("تعذر قراءة ترتيب الصفحة الرئيسية");
  let current: { taim?: number[]; aswad?: number[] } = {};
  try {
    const parsed = JSON.parse(setting?.value || "{}");
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) current = parsed;
  } catch { current = {}; }
  const next = {
    taim: source === "taim" ? ids : Array.isArray(current.taim) ? current.taim : [],
    aswad: source === "aswad" ? ids : Array.isArray(current.aswad) ? current.aswad : [],
  };
  const { error } = await sb.from("settings").upsert({ key: "home_category_order", value: JSON.stringify(next) }, { onConflict: "key" });
  if (error) throw new Error("تعذر حفظ ترتيب الأقسام: " + error.message);
  revalidatePath("/admin/categories");
  revalidatePath("/");
  revalidatePath("/products");
}
