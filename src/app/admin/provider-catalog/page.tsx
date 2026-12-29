import { requirePermission } from "@/lib/auth";
import Link from "next/link";
import Image from "next/image";
import { publishProviderProduct, setProviderCatalogLinkState, removeProviderProductFromStore, updateLinkedProviderProductImage } from "./actions";

import { ASWAD_PROVIDER_CODE, findAswadProviderId } from "../../../../workers/aswad-catalog-sync.mjs";

export const dynamic = "force-dynamic";

type Provider = { id: number; name: string; code: string; active: boolean };
type Category = { id: number; title: string; parent_id: number | null; active: boolean };
type Item = { id: number; provider_id: number; external_product_id: string; external_sku: string; external_name: string; name: string; name_en: string; cost_price: number | string | null; provider_price: number | string | null; currency: string; active: boolean; product_id: number | null; min_qty: number | null; max_qty: number | null; raw_meta: Record<string, unknown> | null; raw_catalog: Record<string, unknown> | null };

export default async function ProviderCatalogPage({ searchParams }: { searchParams: Promise<{ provider?: string; q?: string; linked?: string; page?: string; availability?: string; category?: string }> }) {
  const { sb } = await requirePermission("products.manage");
  const params = await searchParams;
  const providerFilter = Number(params.provider || 0);
  const q = String(params.q || "").trim().slice(0, 100);
  const linked = params.linked === "all";
  const page = Math.max(1, Math.min(10000, Number(params.page || 1) || 1));
  const availability = ["available", "unavailable", "unknown"].includes(String(params.availability || "")) ? String(params.availability) : "";
  const categoryFilter = String(params.category || "").trim().slice(0, 120);
  const [{ data: providers, error: providerError }, { data: categories, error: categoryError }] = await Promise.all([
    sb.from("providers").select("id,name,code,active").neq("code", ASWAD_PROVIDER_CODE).order("name"),
    sb.from("categories").select("id,title,parent_id,active").eq("active", true).order("sort"),
  ]);
  if (providerError || categoryError) throw new Error("تعذر تحميل المزودين أو الأقسام");
  let query = sb.from("provider_products").select("id,provider_id,external_product_id,external_sku,external_name,name,name_en,cost_price,provider_price,currency,active,product_id,min_qty,max_qty,raw_meta,raw_catalog", { count: "exact" }).order("name").range((page - 1) * 25, page * 25 - 1);
  const aswadId = await findAswadProviderId(sb);
  if (aswadId) query = query.neq("provider_id", aswadId);
  if (providerFilter) query = query.eq("provider_id", providerFilter);
  if (!linked) query = query.is("product_id", null);
  if (availability) query = query.eq("raw_meta->metadata->>availability_status", availability);
  if (categoryFilter) query = query.eq("raw_meta->metadata->>category_name", categoryFilter);
  if (q) query = query.or(`name.ilike.%${q.replace(/[,%()]/g, " ")}%,external_sku.ilike.%${q.replace(/[,%()]/g, " ")}%,external_product_id.ilike.%${q.replace(/[,%()]/g, " ")}%`);
  const { data: items, error, count } = await query;
  if (error) throw new Error("تعذر تحميل كتالوج الخدمات: " + error.message);
  const rows = (items || []) as Item[];
  const linkedIds = rows.map(item => item.product_id).filter((id): id is number => Number.isSafeInteger(id));
  const { data: linkedProducts } = linkedIds.length ? await sb.from("products").select("id,image_url").in("id", linkedIds) : { data: [] as {id:number;image_url:string|null}[] };
  const linkedImageById = new Map((linkedProducts || []).map(product => [product.id, product.image_url]));
  const totalRows = count || 0;
  const totalPages = Math.max(1, Math.ceil(totalRows / 25));
  const pageHref = (nextPage: number) => {
    const search = new URLSearchParams();
    if (providerFilter) search.set("provider", String(providerFilter));
    if (q) search.set("q", q);
    if (linked) search.set("linked", "all");
    if (availability) search.set("availability", availability);
    if (categoryFilter) search.set("category", categoryFilter);
    search.set("page", String(nextPage));
    return `/admin/provider-catalog?${search.toString()}`;
  };
  const { data: galleryFiles } = await sb.storage.from("product-images").list("media/products", {
    limit: 60, sortBy: { column: "created_at", order: "desc" },
  });
  const galleryImages = (galleryFiles || [])
    .filter(file => file.id && file.name && ["png", "jpg", "jpeg", "webp", "gif", "avif"].includes(file.name.toLowerCase().split(".").pop() || ""))
    .map(file => {
      const path = `media/products/${file.name}`;
      const { data: publicData } = sb.storage.from("product-images").getPublicUrl(path);
      return { path, name: file.name, url: publicData.publicUrl };
    });
  const providerRows = (providers || []) as Provider[];
  const categoryRows = (categories || []) as Category[];
  return <main className="space-y-5 py-6" dir="rtl">
    <header><p className="text-sm font-semibold text-acc">TAIM STORE / CATALOG</p><h1 className="mt-1 text-3xl font-bold">كتالوج خدمات المزودين</h1><p className="mt-2 text-sm text-muted">مكان موحّد لاستعراض خدمات جميع مزودي API وربط ما تختاره بأقسام المتجر. لا يتم نشر أي خدمة تلقائياً بعد الاستيراد.</p></header>
    <section className="rounded-2xl border border-line bg-panel p-4">
      <form method="get" className="grid gap-3 md:grid-cols-4">
        <label className="text-sm">المزود<select name="provider" defaultValue={providerFilter || ""} className="mt-1 field"><option value="">كل المزودين</option>{providerRows.map(p=><option key={p.id} value={p.id}>{p.name}{p.active?"":" · معطل"}</option>)}</select></label>
        <label className="text-sm md:col-span-2">بحث بالاسم أو SKU أو المعرّف<input name="q" defaultValue={q} className="mt-1 field" placeholder="اكتب اسم الخدمة..." /></label>
        <label className="text-sm">العرض<select name="linked" defaultValue={linked?"all":"unlinked"} className="mt-1 field"><option value="unlinked">غير المرتبط فقط</option><option value="all">كل الخدمات</option></select></label>
        <label className="text-sm">التوفر لدى المزود<select name="availability" defaultValue={availability} className="mt-1 field"><option value="">كل الحالات</option><option value="available">متوفر فقط</option><option value="unavailable">غير متوفر فقط</option><option value="unknown">حالة غير محددة</option></select></label>
        <label className="text-sm">قسم المورد الأصلي<input name="category" defaultValue={categoryFilter} className="mt-1 field" placeholder="مثال: تطبيقات الدردشة"/></label>
        <button className="rounded-xl bg-acc px-4 py-2 font-bold text-white md:col-span-4">بحث وتصفية</button>
      </form>
    </section>
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-bold">الخدمات ({totalRows.toLocaleString("en-US")})</h2><span className="text-xs text-muted">الصفحة {page} من {totalPages} · يعرض {rows.length} من 25 نتيجة كحد أقصى</span></div>
    {totalPages > 1 && <nav className="flex items-center justify-between gap-3 rounded-xl border border-line p-3 text-sm"><span className="text-muted">صفحة {page} / {totalPages}</span><div className="flex gap-2">{page > 1 ? <form method="get" action="/admin/provider-catalog"><input type="hidden" name="page" value={page - 1}/>{providerFilter > 0 && <input type="hidden" name="provider" value={providerFilter}/>}{q && <input type="hidden" name="q" value={q}/>}{linked && <input type="hidden" name="linked" value="all"/>}{availability && <input type="hidden" name="availability" value={availability}/>}{categoryFilter && <input type="hidden" name="category" value={categoryFilter}/>}<button type="submit" className="rounded-lg border border-line px-3 py-2">السابق</button></form> : <span className="rounded-lg border border-line px-3 py-2 opacity-40">السابق</span>}{page < totalPages ? <form method="get" action="/admin/provider-catalog"><input type="hidden" name="page" value={page + 1}/>{providerFilter > 0 && <input type="hidden" name="provider" value={providerFilter}/>}{q && <input type="hidden" name="q" value={q}/>}{linked && <input type="hidden" name="linked" value="all"/>}{availability && <input type="hidden" name="availability" value={availability}/>}{categoryFilter && <input type="hidden" name="category" value={categoryFilter}/>}<button type="submit" className="rounded-lg border border-line px-3 py-2">التالي</button></form> : <span className="rounded-lg border border-line px-3 py-2 opacity-40">التالي</span>}</div></nav>}
    {!rows.length && <div className="rounded-2xl border border-dashed border-line p-8 text-center text-muted">ما لقينا خدمات مطابقة. تأكد من استيراد كتالوج المزود أو غيّر عوامل البحث.</div>}
    {rows.map(item => {
      const provider = providerRows.find(p=>p.id===item.provider_id);
      const cost = Number(item.cost_price ?? item.provider_price ?? 0);
      const providerMin = Number(item.min_qty ?? 0);
      const providerMax = Number(item.max_qty ?? 0);
      const currencyVerified = (item.raw_meta as Record<string, unknown> | null)?.currency_verified === true;
      const sourceCurrency = currencyVerified ? String((item.raw_meta as Record<string, unknown>).source_currency || item.currency || "") : "";
      const linkedProduct = item.product_id;
      const meta = ((item.raw_meta as Record<string, unknown> | null)?.metadata || {}) as Record<string, unknown>;
      const sourceCategory = typeof meta.category_name === "string" ? meta.category_name : "";
      let sourceCategoryImage: string | null = null;
      try {
        const candidate = new URL(String(meta.category_img || ""));
        if (candidate.protocol === "https:" && candidate.hostname.toLowerCase() === "api.alzaeemstore.com" && !candidate.username && !candidate.password) sourceCategoryImage = candidate.toString();
      } catch { /* No trusted supplier category image. */ }
      return <article key={item.id} className="rounded-2xl border border-line bg-panel p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2"><div><h3 className="font-bold">{item.external_name || item.name || item.external_sku}</h3><p className="text-xs text-muted">{provider?.name || "مزود غير معروف"} · SKU: <span dir="ltr">{item.external_sku}</span> · ID: {item.external_product_id}</p>
          {sourceCategory && <div className="mt-2 flex items-center gap-2 rounded-lg border border-line px-2 py-1.5 text-xs">
            {sourceCategoryImage && <Image src={sourceCategoryImage} alt="" width={28} height={28} unoptimized className="h-7 w-7 rounded object-cover"/>}
            <span>قسم المورد الأصلي: <b>{sourceCategory}</b></span>
            {meta.parent_id != null && <span className="text-muted" dir="ltr">parent #{String(meta.parent_id)}</span>}
          </div>}
          {(() => {
            const meta = ((item.raw_meta as Record<string, unknown> | null)?.metadata || {}) as Record<string, unknown>;
            const rawType = String(meta.product_type || "unknown").toLowerCase();
            const typeLabel = rawType === "amount" ? "كمية / شحن" : rawType === "package" ? "باقة / بطاقة" : rawType;
            const availability = String(meta.availability_status || (item.active ? "available" : "unavailable"));
            const availabilityLabel = availability === "available" ? "متوفر لدى الزعيم" : availability === "unavailable" ? "غير متوفر لدى الزعيم" : "حالة التوفر غير محددة";
            const params = Array.isArray(meta.params) ? meta.params : [];
            const schema = Array.isArray(meta.params_schema) ? meta.params_schema : [];
            const qty = meta.qty_values;
            return <div className="mt-2 flex flex-wrap gap-2 text-xs">
              <span className="rounded-full border border-line px-2 py-1">النوع: {typeLabel}</span>
              <span className={`rounded-full px-2 py-1 ${availability === "available" ? "bg-emerald-500/15 text-emerald-400" : "bg-red-500/10 text-red-400"}`}>{availabilityLabel}</span>
              <span className="rounded-full border border-line px-2 py-1">الكمية: {providerMin || "—"} إلى {providerMax || "—"}</span>
              {(params.length > 0 || schema.length > 0) && <span className="rounded-full border border-line px-2 py-1">حقول الطلب: {[...params, ...schema.map((f: any) => typeof f === "string" ? f : f?.label || f?.name || f?.key || f?.param)].filter(Boolean).join("، ")}</span>}
              {Array.isArray(qty) && <span className="rounded-full border border-line px-2 py-1">القيم المحددة: {qty.join("، ")}</span>}
            </div>;
          })()}
</div><div className="text-left"><b>{cost.toLocaleString("en-US",{maximumFractionDigits:4})} {item.currency}</b><p className="text-xs text-muted">تكلفة المزود</p></div></div>
        {linkedProduct ? <div className="space-y-3 border-t border-line pt-3"><div className="flex flex-wrap items-center justify-between gap-2"><span className="text-sm text-muted">مرتبط بمنتج المتجر #{linkedProduct}</span><div className="flex flex-wrap gap-2"><Link href={`/admin/products?edit=${linkedProduct}#product-${linkedProduct}`} className="rounded-lg border border-acc px-3 py-2 text-sm font-semibold text-acc">تعديل المنتج</Link><form action={setProviderCatalogLinkState}><input type="hidden" name="provider_product_id" value={item.id}/><input type="hidden" name="active" value="true"/><button className="rounded-lg border border-line px-3 py-2 text-sm">إظهار / تفعيل</button></form><form action={setProviderCatalogLinkState}><input type="hidden" name="provider_product_id" value={item.id}/><input type="hidden" name="active" value="false"/><button className="rounded-lg border border-line px-3 py-2 text-sm">إخفاء من المتجر</button></form><form action={removeProviderProductFromStore}><input type="hidden" name="provider_product_id" value={item.id}/><button className="rounded-lg border border-red-500/40 px-3 py-2 text-sm text-red-400">إزالة من المتجر</button></form></div></div><details><summary className="cursor-pointer text-sm font-semibold text-acc">تغيير صورة المنتج في المتجر</summary><form action={updateLinkedProviderProductImage} className="mt-3 space-y-3"><input type="hidden" name="provider_product_id" value={item.id}/><div className="flex items-center gap-3">{linkedImageById.get(linkedProduct) && <Image src={linkedImageById.get(linkedProduct)!} alt="" width={64} height={64} unoptimized className="h-16 w-16 rounded-lg border border-line object-contain"/>}<span className="text-xs text-muted">الصورة الحالية · اختر صورة بديلة من مكتبة صور المنتجات</span></div><div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6"><label className="rounded-lg border border-line p-2 text-xs"><input type="radio" name="image_url" value="" defaultChecked={!linkedImageById.get(linkedProduct)}/> بدون صورة</label>{galleryImages.map(image=><label key={image.path} className="cursor-pointer rounded-lg border border-line p-2"><input type="radio" name="image_url" value={image.url} defaultChecked={image.url===linkedImageById.get(linkedProduct)}/><Image src={image.url} alt={image.name} width={120} height={80} unoptimized className="mt-1 h-16 w-full rounded object-contain"/><span className="block truncate text-[11px] text-muted">{image.name}</span></label>)}</div><button className="rounded-lg bg-acc px-4 py-2 text-sm font-bold text-white">حفظ صورة المنتج</button></form></details></div> :
          <details className="border-t border-line pt-3"><summary className="cursor-pointer font-semibold text-acc">اختيار القسم وإضافة للمتجر</summary>
            <form action={publishProviderProduct} className="mt-3 grid gap-3 md:grid-cols-2">
              <input type="hidden" name="provider_product_id" value={item.id}/>
              <label className="text-sm">اسم المنتج بالعربي<input name="display_name" required defaultValue={item.external_name || item.name || item.external_sku} className="mt-1 field"/></label>
              <label className="text-sm">اسم المنتج بالإنجليزي<input name="display_name_en" defaultValue={item.name_en || item.external_name || ""} className="mt-1 field"/></label>
              <label className="text-sm">القسم<select name="category_id" required className="mt-1 field"><option value="">اختر القسم</option>{categoryRows.map(c=><option key={c.id} value={c.id}>{c.parent_id?"— ":""}{c.title}</option>)}</select></label>
              <label className="text-sm">سعر البيع بالدولار<input name="sale_price" type="number" min="0.000001" step="0.000001" required defaultValue={currencyVerified && cost>0 && sourceCurrency==="USD"?(cost*1.2).toFixed(4):""} className="mt-1 field"/><span className="mt-1 block text-xs text-muted">تكلفة المزود: {cost.toLocaleString("en-US",{maximumFractionDigits:4})} {sourceCurrency==="SYP_OLD"?"ل.س قديمة":sourceCurrency || "عملة غير موثقة"}. {!currencyVerified?"هذا السجل قديم ولم تُثبت عملته؛ أعد مزامنة الكتالوج قبل النشر.":sourceCurrency==="USD"?"اقتراح أولي بهامش 20%، راجع السعر قبل النشر.":"لا يوجد سعر افتراضي حتى لا يتم تحويل العملة بالخطأ."}</span></label>
              <label className="text-sm">نسبة الربح %<input name="markup_pct" type="number" min="0" max="10000" step="0.1" defaultValue="20" className="mt-1 field"/></label>
              <label className="text-sm">نموذج الشراء<select name="purchase_model" defaultValue="instant_purchase" className="mt-1 field"><option value="instant_purchase">شراء فوري</option><option value="fixed_packages_with_id">باقات ثابتة + بيانات حساب</option><option value="manual_quantity_with_id">كمية + بيانات حساب</option></select></label>
              <label className="text-sm">الحد الأدنى للكمية<input name="min_qty" type="number" min={Math.max(1,providerMin || 1)} max={providerMax || 2147483647} step="1" required defaultValue={item.min_qty ?? ""} placeholder={providerMin>0?String(providerMin):"أدخل الحد الأدنى"} className="mt-1 field"/><span className="mt-1 block text-xs text-muted">{providerMin>0?`أقل حد يسمح به المزود: ${providerMin}`:"لا توجد حدود موثقة من المزود؛ أدخل الحد يدوياً."}</span></label>
              <label className="text-sm">الحد الأعلى للكمية<input name="max_qty" type="number" min={Math.max(1,providerMin || 1)} max={providerMax || 2147483647} step="1" required defaultValue={item.max_qty ?? ""} placeholder={providerMax>0?String(providerMax):"أدخل الحد الأعلى"} className="mt-1 field"/><span className="mt-1 block text-xs text-muted">{providerMax>0?`أعلى حد يسمح به المزود: ${providerMax}`:"أدخل أكبر كمية مسموحة يدوياً. الحد التقني الأقصى 2,147,483,647، وحد المزود يبقى ملزماً إن كان موثقاً."}</span></label>
              <fieldset className="md:col-span-2 space-y-3">
                <legend className="text-sm font-semibold">اختيار صورة المنتج من معرض الوسائط</legend>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                  <label className="flex cursor-pointer flex-col gap-2 rounded-xl border border-line p-2">
                    <input type="radio" name="image_url" value="" defaultChecked />
                    <span className="flex h-24 items-center justify-center rounded-lg bg-black/10 text-xs text-muted">بدون صورة</span>
                    <span className="text-xs">بدون صورة</span>
                  </label>
                  {galleryImages.map(image => <label key={image.path} className="flex cursor-pointer flex-col gap-2 rounded-xl border border-line p-2">
                    <input type="radio" name="image_url" value={image.url}/>
                    <Image src={image.url} alt={image.name} width={240} height={120} unoptimized className="h-24 w-full rounded-lg bg-black/10 object-contain"/>
                    <span className="truncate text-xs text-muted" title={image.name}>{image.name}</span>
                  </label>)}
                </div>
                {!galleryImages.length && <p className="text-xs text-muted">المعرض فارغ حالياً. ارفع صوراً أولاً من مكتبة الوسائط.</p>}
              </fieldset>
              <div className="md:col-span-2 rounded-xl bg-black/10 p-3 text-xs text-muted">سيُنشر المنتج في المتجر بعد إنشائه وربطه بالقسم. تُنسخ حقول المزود الديناميكية إن كانت متاحة، وقد تحتاج لمراجعة ربط الحقول قبل استقبال الطلبات. لا يتم إرسال أي طلب إلى المزود عند إضافة المنتج.</div>
              <button className="rounded-xl bg-acc px-5 py-3 font-bold text-white md:col-span-2">إنشاء المنتج وربطه بالمزود</button>
            </form>
          </details>}
      </article>;
    })}
  </main>;
}
