"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/auth";

const formSchema = z.object({
  product_id: z.coerce.number().int().positive(),
  provider_id: z.coerce.number().int().positive(),
  provider_product_id: z.preprocess(v => v === "" || v == null ? null : v, z.coerce.number().int().positive().nullable()),
  provider_field_map: z.string().max(12000),
  required_fields: z.string().max(12000),
  optional_fields: z.string().max(12000),
});

function jsonValue<T>(raw: string, label: string, fallback: T): T {
  try { return JSON.parse(raw || JSON.stringify(fallback)) as T; }
  catch { throw new Error(`${label}: JSON غير صالح`); }
}

export async function saveProductMapping(fd: FormData) {
  const { sb } = await requirePermission("products.manage");
  const { data: canManageProviders } = await sb.rpc("has_permission", { p: "providers.manage" });
  if (canManageProviders !== true) throw new Error("تحتاج صلاحية إدارة المزودين والمنتجات معاً");
  const parsed = formSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) throw new Error(parsed.error.issues[0]?.message || "بيانات الربط غير صالحة");
  const v = parsed.data;
  const fieldMap = jsonValue<Record<string, string>>(v.provider_field_map, "Field Mapping", {});
  const required = jsonValue<Array<Record<string, unknown>>>(v.required_fields, "Required Fields", []);
  const optional = jsonValue<Array<Record<string, unknown>>>(v.optional_fields, "Optional Fields", []);
  if (!fieldMap || typeof fieldMap !== "object" || Array.isArray(fieldMap) || Object.entries(fieldMap).some(([k, val]) => !/^[a-zA-Z0-9_.-]{1,80}$/.test(k) || typeof val !== "string" || !/^[a-zA-Z0-9_.-]{1,160}$/.test(val) || /(^|\.)(?:__proto__|constructor|prototype)(\.|$)/.test(val))) throw new Error("Field Mapping يجب أن يكون كائن JSON من أسماء حقول إلى مسارات مصدر صالحة");
  for (const [label, fields] of [["Required Fields", required], ["Optional Fields", optional]] as const) {
    if (!Array.isArray(fields) || fields.length > 50 || fields.some(f => !f || typeof f.key !== "string" || !/^[a-zA-Z0-9_.-]{1,80}$/.test(f.key) || !["string", "number", "integer", "boolean"].includes(String(f.type || "string")))) throw new Error(`${label}: تعريفات الحقول غير صالحة`);
  }
  const { data: provider, error: providerError } = await sb.from("providers").select("id,active").eq("id", v.provider_id).single();
  if (providerError || !provider) throw new Error("المزود المحدد غير موجود");
  if (v.provider_product_id) {
    const { data: item, error } = await sb.from("provider_products").select("id,provider_id").eq("id", v.provider_product_id).single();
    if (error || !item || item.provider_id !== v.provider_id) throw new Error("الخدمة الخارجية لا تتبع المزود المحدد");
  }
  const { error } = await sb.from("products").update({
    provider_id: v.provider_id,
    provider_product_id: v.provider_product_id,
    fulfillment: "api",
    delivery_type: "api",
    provider_field_map: fieldMap,
    required_fields: required,
    optional_fields: optional,
    updated_at: new Date().toISOString(),
  }).eq("id", v.product_id);
  if (error) throw new Error(error.message);
  revalidatePath("/admin/mapping");
  revalidatePath("/products");
}
