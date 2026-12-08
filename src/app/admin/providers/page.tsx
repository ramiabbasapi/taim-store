import { requirePermission } from "@/lib/auth";
import { saveProvider, testProvider, toggleProvider } from "./actions";

export const dynamic = "force-dynamic";

const statusLabel: Record<string, string> = { untested: "لم يُختبر", ok: "متصل", failed: "فشل الاتصال" };

export default async function AdminProvidersPage() {
  const { sb } = await requirePermission("providers.manage");
  const { data: providers, error } = await sb.from("providers")
    .select("id,name,code,base_url,notes,active,service_type,auth_type,secret_ref,mode,request_config,response_config,headers_config,connection_status,last_checked_at,last_error,supports_idempotency,webhook_secret_ref")
    .order("id", { ascending: false });
  if (error) throw new Error(`تعذر تحميل المزودين: ${error.message}`);
  return <div className="space-y-6 py-6" dir="rtl">
    <div><p className="text-sm font-semibold text-acc">TAIM STORE / ADMIN</p><h1 className="mt-1 text-3xl font-bold">إدارة مزودي API</h1><p className="mt-2 text-sm text-muted">إدارة إعدادات الاتصال وربط بيانات الاعتماد من متغيرات بيئة الخادم. لا تُخزَّن المفاتيح السرية في قاعدة البيانات.</p></div>
    <section className="rounded-2xl border border-line bg-panel p-5">
      <h2 className="mb-4 text-xl font-bold">إضافة مزود جديد</h2>
      <form action={saveProvider} className="grid gap-3 md:grid-cols-2">
        <label className="text-sm">اسم المزود<input name="name" required minLength={2} maxLength={100} className="mt-1 field" placeholder="Provider Name" /></label>
        <label className="text-sm">الكود الفريد<input name="code" required pattern="[a-z0-9_]{2,30}" className="mt-1 field" placeholder="provider_code" /></label>
        <label className="text-sm md:col-span-2">Base URL<input name="base_url" type="url" required className="mt-1 field" placeholder="https://api.example.com" /></label>
        <label className="text-sm">نوع الخدمة<select name="service_type" className="mt-1 field"><option value="game_topup">شحن ألعاب</option><option value="app_subscription">اشتراكات تطبيقات</option><option value="bill_payment">دفع فواتير</option><option value="gift_card">بطاقات رقمية</option><option value="other">أخرى</option></select></label>
        <label className="text-sm">نوع المصادقة<select name="auth_type" className="mt-1 field"><option value="bearer">Bearer Token</option><option value="api_key_header">API Key Header</option><option value="basic">Basic Auth</option><option value="hmac" disabled>HMAC (غير مدعوم في generic_http حالياً)</option><option value="none">بدون</option></select></label>
        <label className="text-sm">اسم متغير السر في Railway<input name="secret_ref" className="mt-1 field" placeholder="PROVIDER_X_API_KEY" /></label>
        <label className="text-sm">اسم متغير سر Webhook<input name="webhook_secret_ref" className="mt-1 field" placeholder="PROVIDER_X_WEBHOOK_SECRET" /></label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="supports_idempotency" /> يدعم Idempotency (مهم لمنع الطلبات المكررة)</label>
        <label className="text-sm">البيئة<select name="mode" className="mt-1 field"><option value="sandbox">Sandbox</option><option value="live">Live</option></select></label>
        <label className="text-sm">إعدادات الطلب JSON<textarea name="request_config" rows={5} defaultValue={'{\n  "order_endpoint": "/v1/orders",\n  "health_endpoint": "/health",\n  "timeout_ms": 20000,\n  "field_map": { "user_id": "order.target", "quantity": "order.qty" }\n}'} className="mt-1 field font-mono text-xs" /></label>
        <label className="text-sm">إعدادات الاستجابة JSON<textarea name="response_config" rows={5} defaultValue={'{\n  "status_path": "status",\n  "external_id_path": "id"\n}'} className="mt-1 field font-mono text-xs" /></label>
        <label className="text-sm">Custom Headers JSON<textarea name="headers_config" rows={3} defaultValue="{}" className="mt-1 field font-mono text-xs" /></label>
        <label className="text-sm">ملاحظات<textarea name="notes" rows={3} className="mt-1 field" /></label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="active" defaultChecked /> تفعيل المزود</label>
        <div className="md:col-span-2"><button className="rounded-xl bg-acc px-5 py-3 font-bold text-white">حفظ المزود</button></div>
      </form>
    </section>
    <section className="space-y-3">
      <h2 className="text-xl font-bold">المزودون المسجلون ({providers?.length || 0})</h2>
      {!providers?.length && <div className="rounded-2xl border border-dashed border-line p-8 text-center text-muted">لا يوجد مزودون مسجلون بعد.</div>}
      {providers?.map((p: any) => <article key={p.id} className="rounded-2xl border border-line bg-panel p-5">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-lg font-bold">{p.name}</h3><p className="text-xs text-muted" dir="ltr">{p.code} · {p.base_url}</p></div><div className="flex gap-2 text-xs"><span className={`rounded-full px-3 py-1 ${p.active ? "bg-emerald-500/15 text-emerald-500" : "bg-slate-500/15 text-muted"}`}>{p.active ? "مفعّل" : "معطّل"}</span><span className="rounded-full bg-blue-500/10 px-3 py-1 text-acc">{statusLabel[p.connection_status] || p.connection_status}</span></div></div>
        <p className="mt-3 text-sm text-muted">المصادقة: {p.auth_type} · البيئة: {p.mode} · Idempotency: {p.supports_idempotency ? "مدعوم" : "غير مفعّل"} · Webhook Secret: {p.webhook_secret_ref || "غير مضبوط"} · متغير السر: <b dir="ltr">{p.secret_ref || "—"}</b></p>
        {p.last_error && <p className="mt-2 text-sm text-red-400">آخر خطأ: {p.last_error}</p>}
        <div className="mt-4 flex flex-wrap gap-2">
          <form action={testProvider}><input type="hidden" name="id" value={p.id}/><button className="rounded-lg border border-line px-3 py-2 text-sm font-semibold hover:border-acc">اختبار الاتصال</button></form>
          <form action={toggleProvider}><input type="hidden" name="id" value={p.id}/><input type="hidden" name="active" value={String(!p.active)}/><button className="rounded-lg border border-line px-3 py-2 text-sm font-semibold hover:border-acc">{p.active ? "تعطيل" : "تفعيل"}</button></form>
        </div>
        <details className="mt-4"><summary className="cursor-pointer text-sm font-semibold text-acc">تعديل إعدادات المزود</summary>
          <form action={saveProvider} className="mt-3 grid gap-3 md:grid-cols-2">
            <input type="hidden" name="id" value={p.id}/>
            <label className="text-sm">الاسم<input name="name" required defaultValue={p.name} className="mt-1 field"/></label>
            <label className="text-sm">الكود<input name="code" required pattern="[a-z0-9_]{2,30}" defaultValue={p.code} className="mt-1 field"/></label>
            <label className="text-sm md:col-span-2">Base URL<input name="base_url" type="url" required defaultValue={p.base_url} className="mt-1 field"/></label>
            <label className="text-sm">نوع الخدمة<select name="service_type" defaultValue={p.service_type} className="mt-1 field"><option value="game_topup">شحن ألعاب</option><option value="app_subscription">اشتراكات تطبيقات</option><option value="bill_payment">دفع فواتير</option><option value="gift_card">بطاقات رقمية</option><option value="other">أخرى</option></select></label>
            <label className="text-sm">المصادقة<select name="auth_type" defaultValue={p.auth_type} className="mt-1 field"><option value="none">بدون</option><option value="bearer">Bearer</option><option value="api_key_header">API Key Header</option><option value="basic">Basic</option><option value="hmac" disabled>HMAC غير مدعوم حالياً</option></select></label>
            <label className="text-sm">اسم متغير السر<input name="secret_ref" defaultValue={p.secret_ref || ""} className="mt-1 field" placeholder="PROVIDER_API_KEY"/></label>
            <label className="text-sm">اسم متغير سر Webhook<input name="webhook_secret_ref" defaultValue={p.webhook_secret_ref || ""} className="mt-1 field" placeholder="PROVIDER_WEBHOOK_SECRET"/></label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="supports_idempotency" defaultChecked={p.supports_idempotency}/> يدعم Idempotency</label>
            <label className="text-sm">البيئة<select name="mode" defaultValue={p.mode} className="mt-1 field"><option value="sandbox">Sandbox</option><option value="live">Live</option></select></label>
            <label className="text-sm">إعدادات الطلب<textarea name="request_config" rows={5} defaultValue={JSON.stringify(p.request_config || {}, null, 2)} className="mt-1 field font-mono text-xs"/></label>
            <label className="text-sm">إعدادات الاستجابة<textarea name="response_config" rows={5} defaultValue={JSON.stringify(p.response_config || {}, null, 2)} className="mt-1 field font-mono text-xs"/></label>
            <label className="text-sm">Custom Headers<textarea name="headers_config" rows={3} defaultValue={JSON.stringify(p.headers_config || {}, null, 2)} className="mt-1 field font-mono text-xs"/></label>
            <label className="text-sm">ملاحظات<textarea name="notes" rows={3} defaultValue={p.notes || ""} className="mt-1 field"/></label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="active" defaultChecked={p.active}/> تفعيل المزود</label>
            <div className="md:col-span-2"><button className="rounded-xl bg-acc px-5 py-3 font-bold text-white">حفظ التعديلات</button></div>
          </form>
          <pre className="mt-3 overflow-auto rounded-xl bg-black/20 p-3 text-xs" dir="ltr">{JSON.stringify({ last_checked_at: p.last_checked_at }, null, 2)}</pre>
        </details>
      </article>)}
    </section>
  </div>;
}
