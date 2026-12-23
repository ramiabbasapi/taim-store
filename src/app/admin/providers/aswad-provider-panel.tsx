import Link from "next/link";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getAswadSnapshot } from "@/lib/aswad";
import { findAswadProviderId } from "../../../../workers/aswad-catalog-sync.mjs";
import { saveAswadOverride, setStorefrontSource, syncAswad, testAswadConnection } from "../aswad/actions";

type AswadProduct = { id: number; external_product_id: string; name: string; raw_meta: Record<string, unknown> | null };

export default async function AswadProviderPanel() {
  const db = supabaseAdmin();
  const [providerId, snapshot, sourceResult] = await Promise.all([
    findAswadProviderId(db),
    getAswadSnapshot(),
    db.from("settings").select("value").eq("key", "storefront_source").maybeSingle(),
  ]);
  const storefrontSource = sourceResult.data?.value === "aswad" ? "aswad" : "taim";
  let provider: { connection_status: string; last_checked_at: string | null; last_error: string | null } | null = null;
  let imported = 0;
  let products: AswadProduct[] = [];
  if (providerId) {
    const [status, count, list] = await Promise.all([
      db.from("providers").select("connection_status,last_checked_at,last_error").eq("id", providerId).maybeSingle(),
      db.from("provider_products").select("id", { count: "exact", head: true }).eq("provider_id", providerId),
      db.from("provider_products").select("id,external_product_id,name,raw_meta").eq("provider_id", providerId).order("name").range(0, 24),
    ]);
    provider = status.data;
    imported = count.count ?? 0;
    products = (list.data ?? []) as AswadProduct[];
  }
  const images = products.length ? (await Promise.all(["products", "categories", "brand"].map(async (folder) => {
    const { data } = await db.storage.from("product-images").list(`media/${folder}`, { limit: 100, sortBy: { column: "created_at", order: "desc" } });
    return (data ?? []).filter((file) => file.id && /\.(png|jpe?g|webp)$/i.test(file.name)).map((file) => ({
      name: file.name,
      url: db.storage.from("product-images").getPublicUrl(`media/${folder}/${file.name}`).data.publicUrl,
    }));
  }))).flat() : [];
  return <section className="space-y-3 rounded-2xl border border-line bg-panel p-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 className="text-xl font-bold">ASWAD TOP UP</h2>
        <p className="mt-1 text-sm text-muted">مزود كتالوج للقراءة والاستيراد فقط. لا يتم إرسال طلبات شراء تلقائية إلى ASWAD.</p>
      </div>
      <span className={`rounded-full px-3 py-1 text-xs ${provider?.connection_status === "ok" ? "bg-emerald-500/15 text-emerald-400" : provider?.connection_status === "failed" ? "bg-red-500/10 text-red-400" : "bg-slate-500/15 text-muted"}`}>{provider?.connection_status === "ok" ? "متصل" : provider?.connection_status === "failed" ? "فشل الاتصال" : "لم يُختبر"}</span>
    </div>
    <div className="rounded-xl border border-line p-3 space-y-2">
      <h3 className="font-semibold">مصدر المنتجات المعروضة في المتجر</h3>
      <p className="text-xs text-muted">يظل TAIM هو المصدر الافتراضي. لن يتم التحويل إلى ASWAD إلا بعد استيراد كتالوجه بنجاح.</p>
      <form action={setStorefrontSource} className="flex flex-wrap items-center gap-2">
        <select name="source" defaultValue={storefrontSource} className="field min-w-48">
          <option value="taim">منتجات وأقسام TAIM</option>
          <option value="aswad">منتجات وأقسام ASWAD</option>
        </select>
        <button className="rounded-lg border border-line px-3 py-2 text-sm font-semibold hover:border-acc">حفظ مصدر العرض</button>
      </form>
      <p className="text-xs text-muted">المصدر الحالي: <b>{storefrontSource === "aswad" ? "ASWAD" : "TAIM"}</b></p>
    </div>
    <div className="grid gap-2 text-sm sm:grid-cols-3">
      <p>الأقسام المستوردة: <b>{snapshot?.counts.categories ?? 0}</b></p>
      <p>المنتجات في قاعدة البيانات: <b>{imported}</b></p>
      <p>المنتجات الظاهرة حسب آخر مزامنة: <b>{snapshot?.counts.visible ?? 0}</b></p>
    </div>
    {provider?.last_error && <p role="alert" className="break-words text-sm text-red-400">{provider.last_error}</p>}
    {provider?.last_checked_at && <p className="text-xs text-muted">آخر فحص: {new Date(provider.last_checked_at).toLocaleString("ar")}</p>}
    <div className="flex flex-wrap gap-2">
      <form action={testAswadConnection}><button className="rounded-lg border border-line px-3 py-2 text-sm font-semibold hover:border-acc">اختبار الاتصال</button></form>
      <form action={syncAswad}><button className="rounded-lg bg-acc px-4 py-2 text-sm font-bold text-white">استيراد / تحديث منتجات ASWAD</button></form>
      <Link href="/admin/provider-catalog" className="rounded-lg border border-line px-3 py-2 text-sm">فتح كتالوج الخدمات</Link>
    </div>
    <p className="text-xs text-muted">صور المورد لا تُستورد. صور وأسعار TAIM المخصصة محفوظة بشكل مستقل عن بيانات المزامنة.</p>
    {products.length > 0 && <div className="space-y-2 border-t border-line pt-3">
      <h3 className="font-semibold">تخصيص صورة وسعر TAIM</h3>
      <form action={saveAswadOverride} className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm sm:col-span-2">المنتج<select name="product" required className="field mt-1">{products.map((product) => <option key={product.id} value={product.external_product_id}>{product.name} · #{product.external_product_id}</option>)}</select></label>
        <label className="text-sm">سعر البيع بالدولار<input name="price" type="number" min="0.000001" step="0.000001" placeholder="أدخل سعر البيع" className="field mt-1"/></label>
        <label className="text-sm">صورة TAIM<select name="image_url" className="field mt-1"><option value="">صورة محايدة بدون تخصيص</option>{images.map((image) => <option key={image.url} value={image.url}>{image.name}</option>)}</select></label>
        <p className="text-xs text-muted sm:col-span-2">تُطبّق القيم على المنتج المختار فقط. اترك السعر فارغاً لإزالة سعر البيع المخصص.</p>
        <button className="rounded-lg bg-acc px-4 py-2 text-sm font-bold text-white sm:col-span-2">حفظ تخصيص المنتج</button>
      </form>
    </div>}
  </section>;
}
