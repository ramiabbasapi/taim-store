"use server";

import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth";

type DynamicField = { name?: string; label?: string; type?: string; required?: boolean; placeholder?: string; help_text?: string | null };

export async function publishProviderProduct(fd: FormData) {
  const { sb } = await requirePermission("products.manage");
  const providerProductId = Number(fd.get("provider_product_id"));
  const categoryId = Number(fd.get("category_id"));
  const salePrice = Number(fd.get("sale_price"));
  const purchaseModel = String(fd.get("purchase_model") || "instant_purchase");
  const imageUrl = String(fd.get("image_url") || "").trim();
  const minQtyRaw = String(fd.get("min_qty") ?? "").trim();
  const maxQtyRaw = String(fd.get("max_qty") ?? "").trim();
  const minQty = minQtyRaw === "" ? NaN : Number(minQtyRaw);
  const maxQty = maxQtyRaw === "" ? NaN : Number(maxQtyRaw);
  const displayName = String(fd.get("display_name") || "").trim();
  const displayNameEn = String(fd.get("display_name_en") || "").trim();
  const markupPct = Number(fd.get("markup_pct") || 0);

  if (!Number.isSafeInteger(providerProductId) || providerProductId < 1) throw new Error("منتج المزود غير صالح");
  if (!Number.isSafeInteger(categoryId) || categoryId < 1) throw new Error("اختر قسماً صالحاً");
  if (!Number.isFinite(salePrice) || salePrice <= 0) throw new Error("أدخل سعر بيع صحيحاً");
  if (!["fixed_packages_with_id", "instant_purchase", "manual_quantity_with_id"].includes(purchaseModel)) throw new Error("نموذج الشراء غير صالح");
  if (!Number.isFinite(markupPct) || markupPct < 0 || markupPct > 10000) throw new Error("نسبة الربح غير صالحة");
  if (imageUrl) {
    let selectedUrl: URL;
    try { selectedUrl = new URL(imageUrl); } catch { throw new Error("الصورة المختارة غير صالحة"); }
    const storageOrigin = process.env.NEXT_PUBLIC_SUPABASE_URL ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).origin : "";
    const allowedMediaPath = ["/storage/v1/object/public/product-images/media/products/", "/storage/v1/object/public/product-images/media/categories/", "/storage/v1/object/public/product-images/media/banners/", "/storage/v1/object/public/product-images/media/payment-methods/", "/storage/v1/object/public/product-images/media/brand/"].some(prefix => selectedUrl.pathname.startsWith(prefix));
    if (selectedUrl.protocol !== "https:" || selectedUrl.origin !== storageOrigin || !allowedMediaPath || imageUrl.length > 1000) throw new Error("اختر صورة من معرض وسائط المتجر فقط");
  }

  const { data: source, error: sourceError } = await sb.from("provider_products")
    .select("id,provider_id,external_product_id,external_sku,external_name,name,name_en,cost_price,provider_price,currency,active,raw_meta,raw_catalog,product_id,min_qty,max_qty")
    .eq("id", providerProductId).single();
  if (sourceError || !source || !source.active) throw new Error("خدمة المزود غير موجودة أو غير مفعّلة");
  if (!Number.isSafeInteger(minQty) || minQty < 1 || !Number.isSafeInteger(maxQty) || maxQty < minQty || maxQty > 2147483647) throw new Error("أدخل الحد الأدنى والأعلى كأعداد صحيحة؛ يجب أن يكونا عددين صحيحين بين 1 و2,147,483,647، وألا يتجاوز الحد الأعلى الحد الأدنى.");
  const rawSource = (source.raw_meta || source.raw_catalog || {}) as Record<string, unknown>;
  const sourceMin = Number(source.min_qty ?? rawSource.minCount ?? rawSource.min_count ?? 0);
  const sourceMax = Number(source.max_qty ?? rawSource.maxCount ?? rawSource.max_count ?? 0);
  if (sourceMin > 0 && minQty < sourceMin) throw new Error(`الحد الأدنى لا يمكن أن يقل عن حد المزود (${sourceMin})`);
  if (sourceMax > 0 && maxQty > sourceMax) throw new Error(`الحد الأعلى لا يمكن أن يتجاوز حد المزود (${sourceMax})`);
  if (source.product_id) throw new Error("هذه الخدمة مرتبطة بمنتج في المتجر بالفعل. استخدم تعديل الربط بدلاً من إنشاء نسخة ثانية.");
  const { data: provider, error: providerError } = await sb.from("providers").select("id,active,adapter_code,request_config").eq("id", source.provider_id).single();
  if (providerError || !provider || !provider.active) throw new Error("المزود غير موجود أو غير مفعّل");
  const { data: category, error: categoryError } = await sb.from("categories").select("id,active").eq("id", categoryId).single();
  if (categoryError || !category || !category.active) throw new Error("القسم غير موجود أو غير مفعّل");

  const raw = (source.raw_meta || source.raw_catalog || {}) as Record<string, unknown>;
  if (raw.currency_verified !== true || !["USD", "SYP"].includes(String(raw.source_currency || "").toUpperCase())) throw new Error("عملة تكلفة هذا السجل غير موثقة. أعد مزامنة كتالوج المزود بعد التأكد من العملة الأصلية قبل نشره.");
  const metadata = (raw.metadata && typeof raw.metadata === "object" ? raw.metadata : {}) as Record<string, unknown>;
  const alzaeemParams = Array.isArray(metadata.params) && metadata.params.every((item: unknown) => typeof item === "string")
    ? metadata.params as string[]
    : Array.isArray(metadata.params_schema) ? (metadata.params_schema as any[]).map(field => {
        if (typeof field === "string") return field;
        if (!field || typeof field !== "object") return "";
        return String(field.name ?? field.key ?? field.param ?? field.field ?? "");
      }).filter(Boolean) : [];
  const dynamicFields = Array.isArray(metadata.daynamicFields) ? metadata.daynamicFields as DynamicField[] : [];
  const requiredFields = provider.adapter_code === "alzaeem_api" ? alzaeemParams.map((name: string) => ({
    key: name, label_ar: name, label_en: name, type: "text", required: true,
  })) : dynamicFields.filter(f => f && typeof f.name === "string" && f.name.length > 0).map(f => ({
    key: f.name!,
    label_ar: f.label || f.name!,
    label_en: f.label || f.name!,
    type: ["email", "number", "tel"].includes(String(f.type)) ? f.type : "text",
    required: f.required !== false,
    ...(f.placeholder ? { placeholder_ar: f.placeholder } : {}),
    ...(f.help_text ? { help_ar: f.help_text } : {}),
  }));
  const baseCost = Number(source.cost_price ?? source.provider_price ?? 0);
  const sourceCurrency = String(raw.source_currency || "").toUpperCase();
  if (!["USD", "SYP"].includes(sourceCurrency)) throw new Error("عملة تكلفة المزود غير محددة أو غير مدعومة؛ أعد مزامنة الكتالوج بعد ضبط عملة المزود صراحةً.");
  let baseCostUsd = baseCost;
  if (sourceCurrency === "SYP") {
    const { data: rates, error: rateError } = await sb.from("exchange_rates").select("rate").eq("base_currency", "USD").eq("quote_currency", "SYP").order("effective_at", { ascending: false }).limit(1);
    const rate = Number(rates?.[0]?.rate ?? 0);
    if (rateError || !Number.isFinite(rate) || rate <= 0) throw new Error("تعذر تحديد سعر صرف USD/SYP؛ لم يتم نشر المنتج.");
    baseCostUsd = baseCost / rate;
  }
  const name = displayName || source.external_name || source.name || source.external_sku;
  const nameEn = displayNameEn || source.name_en || source.external_name || name;
  const providerSku = source.external_sku || source.external_product_id;
  const { data: created, error: createError } = await sb.from("products").insert({
    category_id: categoryId,
    name,
    name_en: nameEn,
    description_ar: "",
    description_en: "",
    unit: "خدمة",
    unit_price: salePrice,
    cost_price: Math.max(0, baseCostUsd),
    profit_margin_pct: baseCostUsd > 0 ? ((salePrice - baseCostUsd) / baseCostUsd) * 100 : markupPct,
    min_qty: minQty,
    max_qty: maxQty,
    purchase_model: provider.adapter_code === "alzaeem_api" ? (String(metadata.product_type || "").toLowerCase() === "package" ? (requiredFields.length ? "fixed_packages_with_id" : "instant_purchase") : (requiredFields.length ? "manual_quantity_with_id" : "instant_purchase")) : purchaseModel,
    target_label: requiredFields[0]?.label_ar || "بيانات الحساب",
    target_regex: ".*",
    required_fields: requiredFields,
    optional_fields: [],
    fulfillment: "api",
    delivery_type: "api",
    provider_id: source.provider_id,
    provider_sku: providerSku,
    provider_product_id: source.id,
    provider_field_map: {},
    image_url: imageUrl || null,
    active: true,
    is_featured: false,
    sort: 0,
  }).select("id").single();
  if (createError || !created) throw new Error("تعذر إنشاء المنتج: " + (createError?.message || "خطأ غير معروف"));

  const { error: linkError } = await sb.from("provider_products").update({ product_id: created.id, updated_at: new Date().toISOString() }).eq("id", source.id);
  if (linkError) {
    await sb.from("products").delete().eq("id", created.id);
    throw new Error("تعذر حفظ رابط الخدمة بالمزود: " + linkError.message);
  }

  revalidatePath("/admin/provider-catalog");
  revalidatePath("/admin/products");
  revalidatePath("/admin/mapping");
  revalidatePath("/");
}

export async function setProviderCatalogLinkState(fd: FormData) {
  const { sb } = await requirePermission("products.manage");
  const id = Number(fd.get("provider_product_id"));
  const active = fd.get("active") === "true";
  if (!Number.isSafeInteger(id) || id < 1) throw new Error("الخدمة غير صالحة");
  const { data: row, error } = await sb.from("provider_products").select("id,product_id").eq("id", id).single();
  if (error || !row?.product_id) throw new Error("الخدمة غير مرتبطة بمنتج المتجر");
  const { error: updateError } = await sb.from("products").update({ active, updated_at: new Date().toISOString() }).eq("id", row.product_id);
  if (updateError) throw new Error(updateError.message);
  revalidatePath("/admin/provider-catalog");
  revalidatePath("/");
}


/** Safely remove a linked provider item from the storefront without deleting its provider catalog record or order history. */
export async function removeProviderProductFromStore(fd: FormData) {
  const { sb } = await requirePermission("products.manage");
  const id = Number(fd.get("provider_product_id"));
  if (!Number.isSafeInteger(id) || id < 1) throw new Error("الخدمة غير صالحة");
  const { data: link, error: linkReadError } = await sb.from("provider_products")
    .select("id,product_id").eq("id", id).single();
  if (linkReadError || !link?.product_id) throw new Error("الخدمة غير مرتبطة بمنتج في المتجر");
  const { data: product, error: productReadError } = await sb.from("products")
    .select("id,active,is_archived").eq("id", link.product_id).single();
  if (productReadError || !product) throw new Error("منتج المتجر المرتبط غير موجود");
  const { error: archiveError } = await sb.from("products")
    .update({ active: false, is_archived: true, updated_at: new Date().toISOString() })
    .eq("id", product.id);
  if (archiveError) throw new Error("تعذر أرشفة المنتج: " + archiveError.message);
  const { error: unlinkError } = await sb.from("provider_products")
    .update({ product_id: null, updated_at: new Date().toISOString() })
    .eq("id", id).eq("product_id", product.id);
  if (unlinkError) {
    await sb.from("products").update({ active: product.active, is_archived: product.is_archived }).eq("id", product.id);
    throw new Error("تعذر إزالة الربط؛ أعدنا حالة المنتج كما كانت: " + unlinkError.message);
  }
  revalidatePath("/admin/provider-catalog");
  revalidatePath("/admin/products");
  revalidatePath("/admin/mapping");
  revalidatePath("/products");
  revalidatePath("/");
}


/** Update only the storefront image for an already-linked provider product. */
export async function updateLinkedProviderProductImage(fd: FormData) {
  const { sb } = await requirePermission("products.manage");
  const providerProductId = Number(fd.get("provider_product_id"));
  const imageUrl = String(fd.get("image_url") || "").trim();
  if (!Number.isSafeInteger(providerProductId) || providerProductId < 1) throw new Error("الخدمة غير صالحة");
  const { data: link, error: linkError } = await sb.from("provider_products")
    .select("id,product_id").eq("id", providerProductId).single();
  if (linkError || !link?.product_id) throw new Error("الخدمة غير مرتبطة بمنتج في المتجر");
  if (imageUrl) {
    let selected: URL;
    try { selected = new URL(imageUrl); } catch { throw new Error("رابط الصورة غير صالح"); }
    const storageOrigin = process.env.NEXT_PUBLIC_SUPABASE_URL ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).origin : "";
    if (selected.protocol !== "https:" || selected.origin !== storageOrigin ||
      !selected.pathname.startsWith("/storage/v1/object/public/product-images/media/products/") ||
      imageUrl.length > 1000) throw new Error("اختر صورة من مكتبة صور المنتجات فقط");
  }
  const { error } = await sb.from("products").update({ image_url: imageUrl || null, updated_at: new Date().toISOString() }).eq("id", link.product_id);
  if (error) throw new Error("تعذر تحديث صورة المنتج: " + error.message);
  revalidatePath("/admin/provider-catalog");
  revalidatePath("/admin/products");
  revalidatePath("/products");
  revalidatePath("/");
}
