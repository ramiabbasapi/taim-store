import Image from "next/image";
import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { Card } from "@/components/ui";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getAswadSnapshot, getStorefrontSource } from "@/lib/aswad";
import { findAswadProviderId } from "../../../../workers/aswad-catalog-sync.mjs";
import { saveAswadOverride, setStorefrontSource, syncAswad, testAswadConnection } from "./actions";

export const dynamic = "force-dynamic";

type Row = { external_product_id: string; name: string; active: boolean; cost_price: number | null; raw_catalog: Record<string, unknown>; raw_meta: Record<string, unknown> };

export default async function AswadAdmin({ searchParams }: { searchParams: Promise<{ q?: string; page?: string; product?: string; ok?: string; error?: string }> }) {
  const { sb } = await requirePermission("providers.manage");
  const params = await searchParams;
  const db = supabaseAdmin();
  const [source, snapshot, providerId] = await Promise.all([getStorefrontSource(), getAswadSnapshot(), findAswadProviderId(db)]);
  const q = String(params.q || "").trim().slice(0, 60);
  const page = Math.max(1, Math.min(1000, Math.trunc(Number(params.page)) || 1));
  let rows: Row[] = [];
  let total = 0;
  let selected: Row | null = null;
  let overrides = 0;
  let provider: { connection_status: string; last_checked_at: string | null; last_error: string | null } | null = null;
  if (providerId) {
    const columns = "external_product_id,name,active,cost_price,raw_catalog,raw_meta";
    let query = db.from("provider_products").select(columns, { count: "exact" }).eq("provider_id", providerId).order("name").order("id").range((page - 1) * 20, page * 20 - 1);
    if (q) query = query.ilike("name", `%${q.replace(/[\\%_]/g, "\\$&")}%`);
    const [list, images, status, one] = await Promise.all([
      query,
      db.from("provider_products").select("id", { count: "exact", head: true }).eq("provider_id", providerId).not("raw_meta->>taim_image_url", "is", null),
      db.from("providers").select("connection_status,last_checked_at,last_error").eq("id", providerId).single(),
      params.product ? db.from("provider_products").select(columns).eq("provider_id", providerId).eq("external_product_id", params.product).maybeSingle() : Promise.resolve({ data: null }),
    ]);
    if (list.error) throw new Error("تعذر تحميل منتجات ASWAD");
    rows = list.data as Row[];
    total = list.count ?? 0;
    overrides = images.count ?? 0;
    provider = status.data;
    selected = one.data as Row | null;
  }
  const gallery = selected ? (await Promise.all(["products", "categories", "brand"].map(async (folder) => {
    const { data } = await sb.storage.from("product-images").list(`media/${folder}`, { limit: 100, sortBy: { column: "created_at", order: "desc" } });
    return (data || []).filter((f) => f.id && /\.(png|jpe?g|webp)$/i.test(f.name)).map((f) => ({ name: f.name, url: sb.storage.from("product-images").getPublicUrl(`media/${folder}/${f.name}`).data.publicUrl }));
  }))).flat() : [];
  const d = snapshot?.diagnostics;
  const pageHref = (n: number) => `/admin/aswad?${new URLSearchParams({ q, page: String(n) })}`;
  const current = typeof selected?.raw_meta?.taim_image_url === "string" ? selected.raw_meta.taim_image_url : "";

  return <main className="space-y-4 py-6" dir="rtl">
    <header><p className="text-sm text-acc">TAIM STORE / ADMIN</p><h1 className="text-3xl font-bold">مصدر الكتالوج و ASWAD</h1></header>
    {params.ok && <p role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm">{params.ok}</p>}
    {params.error && <p role="alert" className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-sm">{params.error}</p>}
    <Card className="space-y-3">
      <h2 className="font-bold">مصدر المتجر: {source === "aswad" ? "ASWAD" : "TAIM"}</h2>
      <form action={setStorefrontSource} className="flex flex-wrap gap-2">
        <select name="source" defaultValue={source} className="field"><option value="taim">كتالوج TAIM</option><option value="aswad">كتالوج ASWAD</option></select>
        <button className="rounded-xl bg-acc px-4 py-2 font-bold text-white">حفظ المصدر</button>
      </form>
      <p className="text-xs text-muted">الطلب من منتجات ASWAD معطّل: صيغة استجابة الطلب والحالة غير موثقة ولم يتم التحقق منها.</p>
    </Card>
    <Card className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <form action={testAswadConnection}><button className="rounded-xl border border-line px-4 py-2 text-sm">فحص الاتصال (قراءة فقط)</button></form>
        <form action={syncAswad}><button className="rounded-xl bg-acc px-4 py-2 text-sm font-bold text-white">مزامنة الكتالوج</button></form>
      </div>
      <p className="text-sm">الاتصال: {provider?.connection_status ?? "untested"}{provider?.last_checked_at ? ` · ${new Date(provider.last_checked_at).toISOString()}` : ""}{provider?.last_error ? ` · ${provider.last_error}` : ""}</p>
      <p className="text-sm">آخر مزامنة: {snapshot?.syncedAt ?? "لم تتم بعد"}</p>
      {snapshot && d && <>
        <p className="text-sm">أقسام {snapshot.counts.categories} · منتجات {snapshot.counts.products} · ظاهرة {snapshot.counts.visible} · متوفرة {snapshot.counts.available} · صور TAIM مخصصة {overrides}</p>
        <p className="text-sm">أخطاء الربط: غير مصنف {d.unclassified} · أقسام يتيمة {d.orphanCategories} · أقسام غير صالحة {d.invalidCategories} · منتجات غير صالحة {d.invalidProducts} · سعر غير صالح {d.badPrice} · عملة غير مدعومة {d.badCurrency}</p>
        {d.samples.length > 0 && <p className="text-xs text-muted" dir="ltr">{d.samples.map((s) => `${s.id}: ${s.reason}`).join(" · ")}</p>}
      </>}
    </Card>
    {selected && <Card className="space-y-3">
      <h2 className="font-bold">{selected.name}</h2>
      <p className="text-sm text-muted">تكلفة المزود: <span dir="ltr">${String(selected.raw_catalog?.cost ?? selected.cost_price ?? "—")}</span></p>
      <form action={saveAswadOverride} className="space-y-3">
        <input type="hidden" name="product" value={selected.external_product_id} />
        <label className="block text-sm">سعر البيع بالدولار<input name="price" type="number" min="0.000001" step="0.000001" defaultValue={String(selected.raw_meta?.taim_price_usd ?? "")} className="field mt-1" /></label>
        <div className="grid grid-cols-3 gap-2 lg:grid-cols-6">
          <label className="rounded-xl border border-line p-2 text-xs"><input type="radio" name="image_url" value="" defaultChecked={!current} /> صورة TAIM المحايدة</label>
          {current && !gallery.some((g) => g.url === current) && <label className="rounded-xl border border-line p-2 text-xs"><input type="radio" name="image_url" value={current} defaultChecked /> الصورة الحالية</label>}
          {gallery.map((g) => <label key={g.url} className="rounded-xl border border-line p-2"><input type="radio" name="image_url" value={g.url} defaultChecked={current === g.url} /><Image src={g.url} alt={g.name} width={160} height={90} unoptimized className="h-20 w-full object-contain" /></label>)}
        </div>
        <button className="rounded-xl bg-acc px-4 py-2 font-bold text-white">حفظ</button>
      </form>
    </Card>}
    {providerId && <Card className="space-y-2">
      <form method="get" className="flex gap-2"><input name="q" defaultValue={q} placeholder="بحث" className="field" /><button className="rounded-xl border border-line px-4">بحث</button></form>
      {rows.map((r) => <div key={r.external_product_id} className="flex flex-wrap justify-between gap-2 border-t border-line pt-2 text-sm">
        <span>{r.name} <span className="text-muted">#{r.external_product_id}{r.active ? "" : " · مخفي"}{r.raw_catalog?.available === true ? "" : " · غير متوفر"}</span></span>
        <Link className="text-acc" href={`/admin/aswad?${new URLSearchParams({ q, page: String(page), product: r.external_product_id })}`}>صورة وسعر</Link>
      </div>)}
      <nav className="flex gap-4 text-sm">{page > 1 && <Link href={pageHref(page - 1)}>السابق</Link>}<span>{total} منتج</span>{page * 20 < total && <Link href={pageHref(page + 1)}>التالي</Link>}</nav>
    </Card>}
  </main>;
}
