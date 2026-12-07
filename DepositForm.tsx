"use client";
import { useActionState } from "react";
import { submitDeposit, type DepositState } from "./actions";

type Method = { id: number; name: string; currency: "USD" | "SYP"; min_amount: number; max_amount: number | null; account_info: string; instructions_ar: string; payment_mode: string };

function Result({ state }: { state: DepositState }) {
  return <>{state?.error && <p role="alert" className="rounded-xl border border-red-500/30 p-3 text-sm text-red-500">{state.error}</p>}{state?.ok && <div role="status" className="space-y-2 rounded-xl border border-emerald-500/30 p-3 text-sm text-emerald-500"><p>{state.ok}</p>{state.paymentUrl && <a href={state.paymentUrl} target="_blank" rel="noopener noreferrer" className="inline-flex rounded-lg bg-emerald-600 px-4 py-2 font-bold text-white">الانتقال إلى صفحة الدفع ↗</a>}</div>}</>;
}

function AutomaticMethod({ method, idempotencyKey }: { method: Method; idempotencyKey: string }) {
  const [state, action, pending] = useActionState<DepositState, FormData>(submitDeposit, undefined);
  return <form action={action} className="space-y-3 rounded-2xl border border-line bg-panel p-4">
    <input type="hidden" name="method" value={method.id}/><input type="hidden" name="idempotency_key" value={idempotencyKey}/>
    <div className="flex items-center justify-between gap-2"><b>{method.name}</b><span className="rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-bold text-emerald-500">دفع API</span></div>
    {method.instructions_ar && <p className="whitespace-pre-wrap text-sm text-muted">{method.instructions_ar}</p>}
    <p className="text-xs text-muted">الحد الأدنى: {method.min_amount} {method.currency}{method.max_amount ? ` · الحد الأعلى: ${method.max_amount} ${method.currency}` : ""}. يُضاف الرصيد بعد وصول Webhook صحيح من المزود.</p>
    <label className="block text-sm">المبلغ ({method.currency})<input name="amount" type="number" step="0.001" min={method.min_amount} max={method.max_amount || undefined} required className="field mt-1"/></label>
    <Result state={state}/>
    <button disabled={pending} className="w-full rounded-xl bg-acc px-4 py-3 font-bold text-white disabled:opacity-50">{pending ? "جارٍ إنشاء رابط الدفع…" : "إنشاء رابط دفع آمن"}</button>
  </form>;
}

export function DepositForm({ methods, idempotencyKeys }: { methods: Method[]; idempotencyKeys: Record<number, string> }) {
  const manual = methods.filter(m => m.payment_mode === "manual");
  const automatic = methods.filter(m => m.payment_mode === "automatic");
  const [state, action, pending] = useActionState<DepositState, FormData>(submitDeposit, undefined);
  return <section className="space-y-4">
    {automatic.length > 0 && <div className="space-y-3"><div><h2 className="text-xl font-bold">الإيداع عبر الدفع الإلكتروني</h2><p className="mt-1 text-sm text-muted">أنشئ رابط الدفع لدى المزود. تتم إضافة الرصيد تلقائياً بعد التحقق من Webhook الموقّع.</p></div>{automatic.map(m => <AutomaticMethod key={m.id} method={m} idempotencyKey={idempotencyKeys[m.id]}/>)}</div>}
    {manual.length > 0 && <form action={action} className="space-y-3 rounded-2xl border border-line bg-panel p-5">
      <h2 className="text-lg font-bold">الإيداع اليدوي</h2><p className="text-sm text-muted">حوّل المبلغ إلى بيانات الحساب، ثم أرفق إثبات التحويل. تتم إضافة الرصيد بعد موافقة الإدارة.</p>
      <label className="block text-sm">وسيلة الدفع<select name="method" required className="field mt-1"><option value="">اختر وسيلة الدفع</option>{manual.map(m => <option key={m.id} value={m.id}>{m.name} · {m.currency}</option>)}</select></label>
      {manual.map(m => <details key={m.id} className="rounded-xl border border-line p-3"><summary className="cursor-pointer text-sm font-semibold">بيانات {m.name}</summary><p className="mt-2 whitespace-pre-wrap text-sm text-muted">{m.account_info}</p>{m.instructions_ar && <p className="mt-2 whitespace-pre-wrap text-sm">{m.instructions_ar}</p>}<p className="mt-2 text-xs text-muted">الحد الأدنى: {m.min_amount} {m.currency}{m.max_amount ? ` · الحد الأعلى: ${m.max_amount} ${m.currency}` : ""}</p></details>)}
      <label className="block text-sm">المبلغ<input name="amount" type="number" step="0.001" min="0.001" required className="field mt-1"/></label>
      <label className="block text-sm">رقم التحويل / المرجع<input name="txn" required minLength={6} maxLength={64} pattern="[A-Za-z0-9-]{6,64}" className="field mt-1"/></label>
      <label className="block text-sm">إثبات التحويل (JPG / PNG / WEBP / PDF)<input name="proof" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" required className="mt-1 block w-full text-sm"/></label>
      <Result state={state}/><button disabled={pending} className="w-full rounded-xl bg-acc px-4 py-3 font-bold text-white disabled:opacity-50">{pending ? "جارٍ إرسال الطلب…" : "إرسال طلب الإيداع"}</button>
    </form>}
    {!manual.length && !automatic.length && <div className="rounded-2xl border border-dashed border-line p-6 text-center text-sm text-muted">لا توجد وسائل إيداع مفعّلة حالياً.</div>}
  </section>;
}
