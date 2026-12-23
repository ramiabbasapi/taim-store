import Link from "next/link";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getAswadSnapshot } from "@/lib/aswad";
import { findAswadProviderId } from "../../../../workers/aswad-catalog-sync.mjs";
import { saveAswadOverride, syncAswad, testAswadConnection } from "../aswad/actions";

type AswadProduct = { id: number; external_product_id: string; name: string; raw_meta: Record<string, unknown> | null };

export default async function AswadProviderPanel() {
  const db = supabaseAdmin();
  const [providerId, snapshot] = await Promise.all([findAswadProviderId(db), getAswadSnapshot()]);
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
  const gallery = await Promise.all(["products", "categories", "brand"].map(async (folder) => {
    const { data } = await db.storage.from("product-images").list(`media/${folder}`, { limit: 100, sortBy: { column: "created_at", order: "desc" } });
    return (data ?? []).filter((file) => file.id && /\.(png|jpe?g|webp)$/i.test(file.name)).map((file) => ({
      name: file.name,
      url: db.storage.from("product-images").getPublicUrl(`media/${folder}/${file.name}`).data.publicUrl,
    }));
  }));
  const images = gallery.flat();
  return <section className="space-y-3 rounded-2xl border border-line bg-panel p-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 className="text-xl font-bold">ASWAD TOP UP</h2>
        <p className="mt-1 text-sm text-muted">مزود كتالوج للقراءة والاستيراد فقط. لا يتم إرسال طلبات شراء تلقائية إلى ASWAD.</p>
      </div>
      <span className={`rounded-full px-3 py-1 text-xs ${provider?.connection_status === "ok" ? "bg-emerald-500/15 text-emerald-400" : provider?.connection_status === "failed" ? "bg-red-500/10 text-red-400" : "bg-slate-500/15 text-muted"}`}>{provider?.connection_status === "ok" ? "متصل" : provider?.connection_status === "failed" ? "فشل الاتصال" : "لم يُختبر"}</span>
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
      <Link href="/admin/provider-catalog?provider=aswad" className="rounded-lg border border-line px-3 py-2 text-sm">فتح كتالوج الخدمات</Link>
    </div>
    <p className="text-xs text-muted">صور المورد لا تُستورد. صور وأسعار TAIM المخصصة محفوظة بشكل مستقل عن بيانات المزامنة.</p>
    {products.length > 0 && <div className="space-y-2 border-t border-line pt-3">
      <h3 className="font-semibold">تخصيص صورة وسعر TAIM للمنتجات (أول 25 منتجاً)</h3>
      {products.map((product) => {
        const currentImage = typeof product.raw_meta?.taim_image_url === "string" ? product.raw_meta.taim_image_url : "";
        return <details key={product.id} className="rounded-xl border border-line p-3">
          <summary className="cursor-pointer text-sm font-semibold">{product.name} <span className="text-xs text-muted">#{product.external_product_id}</span></summary>
          <form action={saveAswadOverride} className="mt-3 grid gap-3 sm:grid-cols-2">
            <input type="hidden" name="product" value={product.external_product_id}/>
            <label className="text-sm">سعر البيع بالدولار<input name="price" type="number" min="0.000001" step="0.000001" defaultValue={String(product.raw_meta?.taim_price_usd ?? "")} className="field mt-1"/></label>
            <label className="text-sm">صورة TAIM<select name="image_url" defaultValue={currentImage} className="field mt-1"><option value="">صورة محايدة بدون تخصيص</option>{images.map((image) => <option key={image.url} value={image.url}>{image.name}</option>)}</select></label>
            <button className="rounded-lg bg-acc px-4 py-2 text-sm font-bold text-white sm:col-span-2">حفظ تخصيص المنتج</button>
          </form>
        </details>;
      })}
    </div>}
  </section>;
}
