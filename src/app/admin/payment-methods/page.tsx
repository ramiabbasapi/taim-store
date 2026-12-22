import { requirePermission } from "@/lib/auth";
import { Card, Empty } from "@/components/ui";
import { savePaymentMethod, togglePaymentMethod } from "./actions";
export const dynamic = "force-dynamic";

type PaymentMethodRow = {id:number;name:string;head:string|null;emoji:string|null;currency:string;min_amount:number|string;max_amount:number|string|null;fee_percent:number|string;account_info:string|null;instructions_ar:string|null;payment_mode:string;provider_id:number|null;integration_code:string|null;payment_config:unknown;active:boolean;sort:number;image_url?:string|null};
type ProviderRow = {id:number;name:string;code:string;active:boolean;mode:string;supports_idempotency:boolean;webhook_secret_ref:string|null};

export default async function AdminPaymentMethods() {
  const { sb } = await requirePermission("finance.manage");
  const [{ data: methodData, error }, { data: providerData }] = await Promise.all([
    (async () => { const cols = "id,name,head,emoji,currency,min_amount,max_amount,fee_percent,account_info,instructions_ar,payment_mode,provider_id,integration_code,payment_config,active,sort"; const first = await sb.from("topup_methods").select(cols + ",image_url").order("sort").order("id"); return first.error ? sb.from("topup_methods").select(cols).order("sort").order("id") : first; })(),
    sb.from("providers").select("id,name,code,active,mode,supports_idempotency,webhook_secret_ref").neq("code", "aswad_topup").order("name"),
  ]);
  const methods = methodData as PaymentMethodRow[] | null;
  const providers = providerData as ProviderRow[] | null;
  const form = (m: PaymentMethodRow | null = null) => <form action={savePaymentMethod} className="grid gap-3 md:grid-cols-2">
    {m && <><input type="hidden" name="id" value={m.id} /><input type="hidden" name="image_url" value={m.image_url || ""} /></>}
    <label className="text-sm">اسم الطريقة<input name="name" required defaultValue={m?.name || ""} className="field mt-1" /></label>
    <label className="text-sm">صورة وسيلة الإيداع من المعرض<input name="image" type="file" accept="image/jpeg,image/png,image/webp" className="field mt-1" /><span className="mt-1 block text-xs text-muted">JPG / PNG / WEBP · حتى 5 MB</span></label>
    <label className="text-sm">العنوان الظاهر<input name="head" defaultValue={m?.head || ""} className="field mt-1" /></label>
    <label className="text-sm">العملة<select name="currency" defaultValue={m?.currency || "USD"} className="field mt-1"><option value="USD">USD</option><option value="SYP">SYP</option></select></label>
    <label className="text-sm">نوع التنفيذ<select name="payment_mode" defaultValue={m?.payment_mode || "manual"} className="field mt-1"><option value="manual">يدوي – إثبات ومراجعة أدمن</option><option value="automatic">API – رابط دفع + تأكيد Webhook</option></select></label>
    <label className="text-sm">مزود API<select name="provider_id" defaultValue={m?.provider_id || ""} className="field mt-1"><option value="">اختر المزود</option>{providers?.map(p => <option key={p.id} value={p.id}>{p.name} · {p.mode}{!p.active ? " · معطل" : ""}</option>)}</select></label>
    <label className="text-sm">رمز التكامل<input name="integration_code" defaultValue={m?.integration_code || ""} className="field mt-1" placeholder="bank_checkout" /></label>
    <label className="text-sm">الحد الأدنى<input name="min_amount" type="number" min="0.001" step="0.001" required defaultValue={m?.min_amount || 1} className="field mt-1" /></label>
    <label className="text-sm">الحد الأعلى (اختياري)<input name="max_amount" type="number" min="0.001" step="0.001" defaultValue={m?.max_amount || ""} className="field mt-1" /></label>
    <label className="text-sm">رسوم %<input name="fee_percent" type="number" min="0" max="100" step="0.001" defaultValue={m?.fee_percent || 0} className="field mt-1" /></label>
    <label className="text-sm">الترتيب<input name="sort" type="number" defaultValue={m?.sort || 0} className="field mt-1" /></label>
    <label className="text-sm md:col-span-2">بيانات الحساب (لليدوي)<textarea name="account_info" rows={3} defaultValue={m?.account_info || ""} className="field mt-1" /></label>
    <label className="text-sm md:col-span-2">تعليمات العميل<textarea name="instructions_ar" rows={2} defaultValue={m?.instructions_ar || ""} className="field mt-1" /></label>
    <label className="text-sm md:col-span-2">إعدادات API وWebhook (JSON)<textarea name="payment_config" rows={10} dir="ltr" defaultValue={JSON.stringify(m?.payment_config || {create_endpoint:"/v1/payment-intents",method:"POST",static_body:{},request_fields:{amount:"deposit.amount",currency:"deposit.currency",reference:"deposit.idempotency_key",callback_url:"deposit.webhook_url"},response_payment_url_path:"data.checkout_url",response_reference_path:"data.reference",response_status_path:"status",success_values:["success","created"],webhook:{signature_header:"x-provider-signature",reference_path:"data.reference",status_path:"data.status",amount_path:"data.amount",currency_path:"data.currency",event_id_path:"id",success_values:["paid","completed","success"]}}, null, 2)} className="field mt-1 font-mono text-xs" /></label>
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="active" defaultChecked={m ? m.active : true} /> مفعّلة</label>
    <button className="rounded-xl bg-acc px-5 py-3 font-bold text-white md:col-span-2">{m ? "حفظ التعديلات" : "إضافة طريقة الإيداع"}</button>
  </form>;
  return <main className="space-y-5 py-6" dir="rtl">
    <header><p className="text-sm font-semibold text-acc">TAIM STORE / PAYMENTS</p><h1 className="mt-1 text-3xl font-bold">طرق إيداع المحفظة</h1><p className="mt-2 text-sm text-muted">كل طريقة يمكن أن تكون يدوية، أو مرتبطة بمزود API لإنشاء رابط دفع والتحقق من الدفع عبر Webhook موقّع. لا تضع مفاتيح API هنا؛ تُحفظ كمتغيرات بيئة على الخادم.</p></header>
    <Card><h2 className="mb-4 text-xl font-bold">إضافة طريقة جديدة</h2>{form()}</Card>
    {error ? <Empty title="تعذر تحميل طرق الإيداع" hint={error.message} /> : methods?.map((m) => <Card key={m.id} className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3"><div><b>{m.emoji} {m.name}</b><p className="text-xs text-muted">#{m.id} · {m.currency} · {m.payment_mode === "automatic" ? "API" : "يدوي"} · {m.active ? "مفعّل" : "معطّل"}</p></div><form action={togglePaymentMethod}><input type="hidden" name="id" value={m.id}/><input type="hidden" name="active" value={String(!m.active)}/><button className="rounded-lg border border-line px-3 py-2 text-sm">{m.active ? "تعطيل" : "تفعيل"}</button></form></div>
      {m.payment_mode === "automatic" && <p className="text-xs text-muted">مزود API #{m.provider_id} · {m.integration_code || "بدون رمز"}</p>}
      <details><summary className="cursor-pointer text-sm font-semibold text-acc">تعديل طريقة الإيداع</summary><div className="pt-4">{form(m)}</div></details>
    </Card>)}
  </main>;
}
