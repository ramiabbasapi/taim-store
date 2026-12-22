import { requirePermission } from "@/lib/auth";
import OutboundIpCheck from "./outbound-ip-check";
import { requeueProviderJob, saveProvider, syncProviderCatalog, testProvider, toggleProvider } from "./actions";

import { ASWAD_PROVIDER_CODE } from "../../../../workers/aswad-catalog-sync.mjs";

export const dynamic = "force-dynamic";

const statusLabel: Record<string, string> = { untested: "لم يُختبر", ok: "متصل", failed: "فشل الاتصال" };
type ProviderRow = {id:number;name:string;code:string;base_url:string;adapter_code:string;notes:string|null;active:boolean;service_type:string;auth_type:string;secret_ref:string|null;mode:string;request_config:unknown;response_config:unknown;headers_config:unknown;connection_status:string;last_checked_at:string|null;last_error:string|null;supports_idempotency:boolean;webhook_secret_ref:string|null};
type ProviderJobRow = {queue_id:number;order_id:number;provider_name:string|null;queue_status:string;attempts:number;max_attempts:number;last_error:string|null;queue_created_at:string;order_status:string;product_name:string;target:string|null};

export default async function AdminProvidersPage() {
  const { sb } = await requirePermission("providers.manage");
  const [{ data: providers, error }, { data: jobs, error: queueError }] = await Promise.all([
    sb.from("providers")
      .select("id,name,code,base_url,adapter_code,notes,active,service_type,auth_type,secret_ref,mode,request_config,response_config,headers_config,connection_status,last_checked_at,last_error,supports_idempotency,webhook_secret_ref")
      .neq("code", ASWAD_PROVIDER_CODE)
      .order("id", { ascending: false }),
    sb.rpc("admin_list_provider_jobs", { p_status: null, p_limit: 100 }),
  ]);
  if (error) throw new Error(`تعذر تحميل المزودين: ${error.message}`);
  const providerRows = providers as ProviderRow[] | null;
  const jobsRows = jobs as ProviderJobRow[] | null;
  return <div className="space-y-6 py-6" dir="rtl">
    <OutboundIpCheck />
    <div><p className="text-sm font-semibold text-acc">TAIM STORE / ADMIN</p><h1 className="mt-1 text-3xl font-bold">إدارة مزودي API</h1><p className="mt-2 text-sm text-muted">إدارة إعدادات الاتصال وربط بيانات الاعتماد من متغيرات بيئة الخادم. لا تُخزَّن المفاتيح السرية في قاعدة البيانات.</p></div>
    <section className="rounded-2xl border border-line bg-panel p-5">
      <h2 className="mb-4 text-xl font-bold">إضافة مزود جديد</h2>
      <form action={saveProvider} className="grid gap-3 md:grid-cols-2">
        <label className="text-sm">اسم المزود<input name="name" required minLength={2} maxLength={100} className="mt-1 field" placeholder="Provider Name" /></label>
        <label className="text-sm">الكود الفريد<input name="code" required pattern="[a-z0-9_]{2,30}" className="mt-1 field" placeholder="provider_code" /></label>
        <label className="text-sm md:col-span-2">Base URL<input name="base_url" type="url" required className="mt-1 field" placeholder="https://server.halabtech.com" /></label>
        <label className="text-sm">نوع الموصل<select name="adapter_code" className="mt-1 field"><option value="generic_http">موصل HTTP عام</option><option value="mega_api">MEGA API (شحن الألعاب)</option><option value="dhru_fusion">Dhru Fusion V6.1 (HalabTech)</option><option value="alzaeem_api">Alzaeem Store API (كتالوج فقط + ربط يدوي)</option></select></label>
        <label className="text-sm">نوع الخدمة<select name="service_type" className="mt-1 field"><option value="game_topup">شحن ألعاب</option><option value="app_subscription">اشتراكات تطبيقات</option><option value="bill_payment">دفع فواتير</option><option value="gift_card">بطاقات رقمية</option><option value="other">أخرى</option></select></label>
        <label className="text-sm">نوع المصادقة<select name="auth_type" defaultValue="api_key_header" className="mt-1 field"><option value="bearer">Bearer Token</option><option value="api_key_header">API Key Header</option><option value="basic">Basic Auth</option><option value="hmac" disabled>HMAC (غير مدعوم في generic_http حالياً)</option><option value="none">بدون</option></select><span className="mt-1 block text-xs text-muted">MEGA API يتطلب apiToken. Dhru Fusion يرسل API Access Key ضمن POST form.</span></label>
        <label className="text-sm">اسم متغير السر في Railway<input name="secret_ref" className="mt-1 field" placeholder="HALABTECH_API_KEY" /></label>
        <label className="text-sm">اسم متغير سر Webhook<input name="webhook_secret_ref" className="mt-1 field" placeholder="PROVIDER_X_WEBHOOK_SECRET" /></label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="supports_idempotency" /> يدعم Idempotency (مهم لمنع الطلبات المكررة)</label>
        <label className="text-sm">البيئة<select name="mode" className="mt-1 field"><option value="sandbox">Sandbox</option><option value="live">Live</option></select></label>
        <label className="text-sm">إعدادات الطلب JSON<textarea name="request_config" rows={5} defaultValue={'{\n  "api_endpoint": "/api/index.php",\n  "username": "rami.abbas.2015",\n  "timeout_ms": 25000\n}'} className="mt-1 field font-mono text-xs" /></label>
        <label className="text-sm">إعدادات الاستجابة JSON<textarea name="response_config" rows={5} defaultValue={'{\n  "status_path": "status",\n  "external_id_path": "id"\n}'} className="mt-1 field font-mono text-xs" /></label>
        <label className="text-sm">Custom Headers JSON<textarea name="headers_config" rows={3} defaultValue="{}" className="mt-1 field font-mono text-xs" /></label>
        <label className="text-sm">ملاحظات<textarea name="notes" rows={3} className="mt-1 field" /></label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="active" defaultChecked /> تفعيل المزود</label>
        <div className="md:col-span-2"><button className="rounded-xl bg-acc px-5 py-3 font-bold text-white">حفظ المزود</button></div>
      </form>
    </section>
    <section className="space-y-3">
      <div>
        <h2 className="text-xl font-bold">مراقبة طابور التنفيذ</h2>
        <p className="text-sm text-muted">إعادة المحاولة مسموحة فقط بعد التحقق يدوياً من أن المزود لم ينفّذ الطلب.</p>
      </div>
      {queueError ? <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">تعذر تحميل طابور التنفيذ. تأكد من تطبيق migration 019 وصلاحيات providers.manage.</div> :
        !jobsRows?.length ? <div className="rounded-2xl border border-dashed border-line p-6 text-center text-muted">لا توجد مهام تنفيذ حالياً.</div> :
          jobsRows.map((job) => <article key={job.queue_id} className="rounded-2xl border border-line bg-panel p-4">
            <div className="flex flex-wrap justify-between gap-2">
              <div>
                <b>مهمة #{job.queue_id} · طلب #{job.order_id} · {job.product_name}</b>
                <p className="text-sm text-muted">المزود: {job.provider_name || "غير محدد"} · الحالة: {job.queue_status} / {job.order_status} · المحاولات: {job.attempts}/{job.max_attempts}</p>
                {job.target && <p className="text-xs text-muted" dir="ltr">{job.target}</p>}
              </div>
              <span className="text-xs text-muted">{new Date(job.queue_created_at).toLocaleString("ar")}</span>
            </div>
            {job.last_error && <p className="mt-2 break-words text-sm text-red-300">{job.last_error}</p>}
            {["manual_review", "failed"].includes(job.queue_status) && <form action={requeueProviderJob} className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3">
              <input type="hidden" name="queue_id" value={job.queue_id} />
              <input name="note" required minLength={8} maxLength={1000} className="field min-w-0 flex-1" placeholder="نتيجة التحقق لدى المزود (8 أحرف على الأقل)" />
              <button className="rounded-xl bg-amber-600 px-4 py-2 text-sm font-bold text-white">إعادة بعد التحقق فقط</button>
            </form>}
          </article>)}
    </section>
    <section className="space-y-3">
      <h2 className="text-xl font-bold">المزودون المسجلون ({providerRows?.length || 0})</h2>
      {!providerRows?.length && <div className="rounded-2xl border border-dashed border-line p-8 text-center text-muted">لا يوجد مزودون مسجلون بعد.</div>}
      {providerRows?.map((p) => <article key={p.id} className="rounded-2xl border border-line bg-panel p-5">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-lg font-bold">{p.name}</h3><p className="text-xs text-muted" dir="ltr">{p.code} · {p.adapter_code} · {p.base_url}</p></div><div className="flex gap-2 text-xs"><span className={`rounded-full px-3 py-1 ${p.active ? "bg-emerald-500/15 text-emerald-500" : "bg-slate-500/15 text-muted"}`}>{p.active ? "مفعّل" : "معطّل"}</span><span className="rounded-full bg-blue-500/10 px-3 py-1 text-acc">{statusLabel[p.connection_status] || p.connection_status}</span></div></div>
        <p className="mt-3 text-sm text-muted">المصادقة: {p.auth_type} · البيئة: {p.mode} · Idempotency: {p.supports_idempotency ? "مدعوم" : "غير مفعّل"} · Webhook Secret: {p.webhook_secret_ref || "غير مضبوط"} · متغير السر: <b dir="ltr">{p.secret_ref || "—"}</b></p>
        {p.last_error && <p className="mt-2 text-sm text-red-400">آخر خطأ: {p.last_error}</p>}
        <div className="mt-4 flex flex-wrap gap-2">
          <form action={testProvider}><input type="hidden" name="id" value={p.id}/><button className="rounded-lg border border-line px-3 py-2 text-sm font-semibold hover:border-acc">اختبار الاتصال</button></form>
          <form action={syncProviderCatalog}><input type="hidden" name="id" value={p.id}/><button className="rounded-lg border border-line px-3 py-2 text-sm font-semibold hover:border-acc">استيراد / تحديث الكتالوج</button></form>
          <form action={toggleProvider}><input type="hidden" name="id" value={p.id}/><input type="hidden" name="active" value={String(!p.active)}/><button className="rounded-lg border border-line px-3 py-2 text-sm font-semibold hover:border-acc">{p.active ? "تعطيل" : "تفعيل"}</button></form>
        </div>
        <details className="mt-4"><summary className="cursor-pointer text-sm font-semibold text-acc">تعديل إعدادات المزود</summary>
          <form action={saveProvider} className="mt-3 grid gap-3 md:grid-cols-2">
            <input type="hidden" name="id" value={p.id}/>
            <label className="text-sm">الاسم<input name="name" required defaultValue={p.name} className="mt-1 field"/></label>
            <label className="text-sm">الكود<input name="code" required pattern="[a-z0-9_]{2,30}" defaultValue={p.code} className="mt-1 field"/></label>
            <label className="text-sm md:col-span-2">Base URL<input name="base_url" type="url" required defaultValue={p.base_url} className="mt-1 field"/></label>
            <label className="text-sm">نوع الموصل<select name="adapter_code" defaultValue={p.adapter_code || "generic_http"} className="mt-1 field"><option value="generic_http">موصل HTTP عام</option><option value="mega_api">MEGA API (شحن الألعاب)</option><option value="dhru_fusion">Dhru Fusion V6.1 (HalabTech)</option><option value="alzaeem_api">Alzaeem Store API (كتالوج فقط + ربط يدوي)</option></select></label>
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
