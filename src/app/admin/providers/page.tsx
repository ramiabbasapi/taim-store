import { requirePermission } from "@/lib/auth";
import { Card, Empty } from "@/components/ui";
import { createProvider } from "./actions";
import { ProviderTestButton, ProviderToggleButton } from "./ProviderActions";

export const dynamic = "force-dynamic";
const statusLabel: Record<string, string> = { ok: "متصل", failed: "فشل الاتصال", untested: "لم يُختبر" };

export default async function ProvidersPage({ searchParams }: { searchParams: Promise<{ created?: string; error?: string }> }) {
  const sp = await searchParams;
  const { sb } = await requirePermission("providers.manage");
  const { data, error } = await sb.from("providers").select("id,name,code,base_url,auth_type,secret_ref,active,mode,connection_status,last_checked_at,last_error,timeout_ms").order("id", { ascending: false });
  return <div className="space-y-6">
    <div><p className="text-sm font-semibold text-acc">TAIM STORE / CONTROL CENTER</p><h1 className="mt-1 text-3xl font-bold">إدارة مزودي API</h1><p className="mt-2 text-sm text-muted">إضافة مزود مستقل واختبار اتصال آمن. لا تُخزَّن مفاتيح المزودين داخل قاعدة البيانات أو المتصفح؛ تُقرأ من متغيرات بيئة الخادم.</p></div>
    {sp.created && <p className="rounded-xl border border-ok/40 bg-panel p-3 text-sm text-ok">تمت إضافة المزود. أضف السر إلى متغيرات Railway ثم اختبر الاتصال.</p>}
    {sp.error && <p className="rounded-xl border border-err/40 bg-panel p-3 text-sm text-err">{sp.error}</p>}
    <Card>
      <h2 className="mb-4 text-xl font-bold">إضافة مزود جديد</h2>
      <form action={createProvider} className="grid gap-3 md:grid-cols-2">
        <label className="space-y-1 text-sm">اسم المزود<input required name="name" minLength={2} className="w-full rounded-xl border border-line bg-panel2 p-3" placeholder="Provider name" /></label>
        <label className="space-y-1 text-sm">رمز داخلي<input required name="code" pattern="[a-z0-9_]{2,30}" className="w-full rounded-xl border border-line bg-panel2 p-3" placeholder="provider_code" /></label>
        <label className="space-y-1 text-sm md:col-span-2">Base URL<input required type="url" name="base_url" placeholder="https://api.example.com" className="w-full rounded-xl border border-line bg-panel2 p-3" /></label>
        <label className="space-y-1 text-sm">نوع المصادقة<select name="auth_type" className="w-full rounded-xl border border-line bg-panel2 p-3"><option value="none">بدون</option><option value="bearer">Bearer Token</option><option value="api_key_header">API Key Header</option><option value="basic">Basic Auth</option></select></label>
        <label className="space-y-1 text-sm">اسم متغير السر على Railway<input name="secret_ref" pattern="[A-Z][A-Z0-9_]{2,100}" className="w-full rounded-xl border border-line bg-panel2 p-3" placeholder="TAIM_PROVIDER_X_KEY" /></label>
        <label className="space-y-1 text-sm">مسار اختبار الاتصال<input required name="test_path" className="w-full rounded-xl border border-line bg-panel2 p-3" placeholder="/api/status" /></label>
        <label className="space-y-1 text-sm">طريقة الاختبار<select name="test_method" className="w-full rounded-xl border border-line bg-panel2 p-3"><option>GET</option><option>POST</option></select></label>
        <label className="space-y-1 text-sm">مهلة الاتصال (ms)<input required type="number" min="1000" max="60000" defaultValue="15000" name="timeout_ms" className="w-full rounded-xl border border-line bg-panel2 p-3" /></label>
        <div className="flex items-end"><button className="w-full rounded-xl bg-gradient-to-br from-acc2 to-acc p-3 font-bold text-white">حفظ المزود</button></div>
      </form>
      <p className="mt-3 text-xs text-muted">ملاحظة: هذا النموذج يحفظ بيانات الاتصال فقط. يجب إضافة قيمة السر باسم المتغير المحدد في Railway Variables قبل الاختبار. لا يتم تفعيل المزود تلقائياً.</p>
    </Card>
    <div className="flex items-center justify-between"><h2 className="text-xl font-bold">المزودون المسجلون</h2><span className="text-sm text-muted">{data?.length ?? 0} مزود</span></div>
    {error ? <Empty title="تعذّر تحميل المزودين" /> : !data?.length ? <Empty title="لا يوجد مزودون بعد" hint="أضف أول مزود من النموذج أعلاه" /> : data.map((p) => <Card key={p.id} className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
      <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h3 className="font-bold">{p.name}</h3><span className="rounded-full border border-line px-2 py-0.5 text-xs">{statusLabel[p.connection_status] ?? p.connection_status}</span><span className="rounded-full border border-line px-2 py-0.5 text-xs">{p.mode}</span></div><p className="mt-1 break-all text-xs text-muted" dir="ltr">{p.base_url} · {p.code}</p><p className="mt-1 text-xs text-muted">المصادقة: {p.auth_type} · السر: {p.secret_ref || "غير محدد"} · المهلة: {p.timeout_ms}ms</p>{p.last_error && <p className="mt-1 text-xs text-err">{p.last_error}</p>}</div>
      <div className="flex flex-wrap items-start gap-2"><ProviderTestButton id={p.id} /><ProviderToggleButton id={p.id} active={p.active} /></div>
    </Card>)}
  </div>;
}
