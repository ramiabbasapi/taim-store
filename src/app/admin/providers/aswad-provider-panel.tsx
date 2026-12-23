import { supabaseAdmin } from "@/lib/supabase/admin";
import { getAswadSnapshot } from "@/lib/aswad";
import { findAswadProviderId } from "../../../../workers/aswad-catalog-sync.mjs";
import { syncAswad, testAswadConnection } from "../aswad/actions";

export default async function AswadProviderPanel() {
  const db = supabaseAdmin();
  const [providerId, snapshot] = await Promise.all([findAswadProviderId(db), getAswadSnapshot()]);
  let provider: { connection_status: string; last_checked_at: string | null; last_error: string | null } | null = null;
  let imported = 0;
  if (providerId) {
    const [status, count] = await Promise.all([
      db.from("providers").select("connection_status,last_checked_at,last_error").eq("id", providerId).maybeSingle(),
      db.from("provider_products").select("id", { count: "exact", head: true }).eq("provider_id", providerId),
    ]);
    provider = status.data;
    imported = count.count ?? 0;
  }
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
    </div>
    <p className="text-xs text-muted">صور المورد لا تُستورد. صور وأسعار TAIM المخصصة محفوظة بشكل مستقل عن بيانات المزامنة.</p>
  </section>;
}
