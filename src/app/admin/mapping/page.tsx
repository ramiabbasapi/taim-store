import { requirePermission } from "@/lib/auth";
import { saveProductMapping } from "./actions";

import { ASWAD_PROVIDER_CODE, findAswadProviderId } from "../../../../workers/aswad-catalog-sync.mjs";

export const dynamic = "force-dynamic";

type ProductRow = { id:number; name:string; name_en:string|null; provider_id:number|null; provider_product_id:number|null; fulfillment:string|null; delivery_type:string|null; provider_field_map:Record<string,unknown>|null; required_fields:unknown; optional_fields:unknown };
type ProviderRow = { id:number; name:string; active:boolean };
type ProviderProductRow = { id:number; provider_id:number; external_sku:string; external_name:string|null; active:boolean; cost_price:number|string|null; currency:string; raw_meta:Record<string,unknown>|null };

export default async function AdminProductMappingPage() {
  const { sb } = await requirePermission("products.manage");
  const { data: canManageProviders } = await sb.rpc("has_permission", { p: "providers.manage" });
  if (canManageProviders !== true) return <div className="py-10 text-center text-muted">تحتاج صلاحية إدارة المنتجات والمزودين معاً.</div>;
  const [{ data: products, error: productError }, { data: providers, error: providerError }, { data: providerProducts, error: itemsError }] = await Promise.all([
    sb.from("products").select("id,name,name_en,provider_id,provider_product_id,fulfillment,delivery_type,provider_field_map,required_fields,optional_fields").order("id", { ascending: true }).limit(200),
    sb.from("providers").select("id,name,active").neq("code", ASWAD_PROVIDER_CODE).order("id", { ascending: true }),
    sb.from("provider_products").select("id,provider_id,external_sku,external_name,active,cost_price,currency,raw_meta").neq("provider_id", (await findAswadProviderId(sb)) ?? 0).order("id", { ascending: true }).limit(1000),
  ]);
  if (productError || providerError || itemsError) throw new Error("تعذر تحميل بيانات ربط المنتجات والمزودين. تأكد من تطبيق migrations والصلاحيات.");
  const typedProducts = products as ProductRow[] | null;
  const typedProviders = providers as ProviderRow[] | null;
  const typedProviderProducts = providerProducts as ProviderProductRow[] | null;
  return <div className="space-y-6 py-6" dir="rtl">
    <header><p className="text-sm font-semibold text-acc">TAIM STORE / ADMIN</p><h1 className="mt-1 text-3xl font-bold">ربط المنتجات بخدمات المزودين</h1><p className="mt-2 text-sm text-muted">اربط المنتج الداخلي بمزود وخدمة خارجية، ثم عرّف تحويل الحقول والتحقق منها بصيغة JSON.</p></header>
    {!typedProviders?.length && <div className="rounded-xl border border-dashed border-line p-6 text-muted">أضف مزود API أولاً من صفحة إدارة المزودين.</div>}
    {typedProducts?.map((product) => <section key={product.id} className="rounded-2xl border border-line bg-panel p-5">
      <div className="mb-4"><h2 className="text-lg font-bold">{product.name}</h2><p className="text-xs text-muted">#{product.id} · {product.name_en || "بدون اسم إنجليزي"} · التنفيذ الحالي: {product.delivery_type || product.fulfillment}</p></div>
      <form action={saveProductMapping} className="grid gap-3 md:grid-cols-2">
        <input type="hidden" name="product_id" value={product.id}/>
        <label className="text-sm">المزود<select name="provider_id" required defaultValue={product.provider_id || ""} className="mt-1 field"><option value="" disabled>اختر مزوداً</option>{typedProviders?.map((p) => <option key={p.id} value={p.id} disabled={!p.active}>{p.name}{p.active ? "" : " (معطل)"}</option>)}</select></label>
        <label className="text-sm">الخدمة الخارجية<select name="provider_product_id" defaultValue={product.provider_product_id || ""} className="mt-1 field"><option value="">تحديد لاحقاً / دون خدمة مرتبطة</option>{typedProviderProducts?.map((item) => <option key={item.id} value={item.id}>{item.external_name || item.external_sku} · {item.cost_price ?? "—"} {item.currency} · #{item.provider_id}{Array.isArray((item.raw_meta?.metadata as Record<string,unknown>|undefined)?.daynamicFields) ? ` · ${((item.raw_meta?.metadata as Record<string,unknown>).daynamicFields as unknown[]).length} حقول` : ""}{item.active ? "" : " (معطلة)"}</option>)}</select></label>
        <label className="text-sm">Request Field Mapping<textarea name="provider_field_map" rows={5} defaultValue={JSON.stringify(product.provider_field_map || {}, null, 2)} className="mt-1 field font-mono text-xs" dir="ltr"/><span className="mt-1 block text-xs text-muted">مثال: {`{ "user_id": "order.target", "quantity": "order.qty" }`}</span></label>
        <label className="text-sm">Required Fields<textarea name="required_fields" rows={5} defaultValue={JSON.stringify(product.required_fields || [{ key: "target", type: "string", required: true }], null, 2)} className="mt-1 field font-mono text-xs" dir="ltr"/></label>
        <label className="text-sm">Optional Fields<textarea name="optional_fields" rows={4} defaultValue={JSON.stringify(product.optional_fields || [], null, 2)} className="mt-1 field font-mono text-xs" dir="ltr"/></label>
        <div className="flex items-end"><button className="rounded-xl bg-acc px-5 py-3 font-bold text-white">حفظ ربط المنتج</button></div>
      </form>
    </section>)}
  </div>;
}
