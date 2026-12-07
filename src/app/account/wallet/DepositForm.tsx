"use client";

import { useActionState } from "react";
import { submitDeposit, type DepositState } from "./actions";

type Method = { id: number; name: string; currency: "USD" | "SYP"; min_amount: number; max_amount: number | null; account_info: string; instructions_ar: string; payment_mode: string };

export function DepositForm({ methods }: { methods: Method[] }) {
  const [state, action, pending] = useActionState<DepositState, FormData>(submitDeposit, undefined);
  return <form action={action} className="space-y-3 rounded-2xl border border-line bg-panel p-5">
    <h2 className="text-lg font-bold">طلب إيداع يدوي</h2>
    <p className="text-sm text-muted">اختر وسيلة دفع يدوية، حوّل المبلغ إلى بيانات الحساب، ثم أرفق إثبات التحويل. تتم إضافة الرصيد بعد موافقة الإدارة فقط.</p>
    <label className="block text-sm">وسيلة الدفع
      <select name="method" required className="field mt-1">
        <option value="">اختر وسيلة الدفع</option>
        {methods.filter(m => m.payment_mode === "manual").map(m => <option key={m.id} value={m.id}>{m.name} · {m.currency}</option>)}
      </select>
    </label>
    {methods.filter(m => m.payment_mode === "manual").map(m => <details key={m.id} className="rounded-xl border border-line p-3">
      <summary className="cursor-pointer text-sm font-semibold">بيانات {m.name}</summary>
      <p className="mt-2 whitespace-pre-wrap text-sm text-muted">{m.account_info}</p>
      {m.instructions_ar && <p className="mt-2 whitespace-pre-wrap text-sm">{m.instructions_ar}</p>}
      <p className="mt-2 text-xs text-muted">الحد الأدنى: {m.min_amount} {m.currency}{m.max_amount ? ` · الحد الأعلى: ${m.max_amount} ${m.currency}` : ""}</p>
    </details>)}
    <label className="block text-sm">المبلغ (بعملة وسيلة الدفع المختارة)<input name="amount" type="number" step="0.001" min="0.001" required className="field mt-1" /></label>
    <label className="block text-sm">رقم التحويل / المرجع<input name="txn" required minLength={6} maxLength={40} pattern="[A-Za-z0-9]{6,40}" className="field mt-1" /></label>
    <label className="block text-sm">إثبات التحويل (JPG / PNG / WEBP / PDF)<input name="proof" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" required className="mt-1 block w-full text-sm" /></label>
    {state?.error && <p role="alert" className="rounded-xl border border-red-500/30 p-3 text-sm text-red-500">{state.error}</p>}
    {state?.ok && <p role="status" className="rounded-xl border border-emerald-500/30 p-3 text-sm text-emerald-500">{state.ok}</p>}
    <button disabled={pending || !methods.some(m => m.payment_mode === "manual")} className="w-full rounded-xl bg-acc px-4 py-3 font-bold text-white disabled:opacity-50">{pending ? "جارٍ إرسال الطلب…" : "إرسال طلب الإيداع"}</button>
    {!methods.some(m => m.payment_mode === "manual") && <p className="text-sm text-muted">لا توجد وسائل إيداع يدوية مفعّلة حالياً.</p>}
  </form>;
}
