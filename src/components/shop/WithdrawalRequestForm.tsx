"use client";

import { useActionState } from "react";
import { requestWithdrawal, type WithdrawalState } from "@/app/account/wallet/actions";

export function WithdrawalRequestForm() {
  const [state, submit, pending] = useActionState<WithdrawalState, FormData>(requestWithdrawal, undefined);
  return (
    <form action={submit} className="grid gap-3 rounded-2xl border border-line bg-panel p-4 sm:grid-cols-2">
      <label className="text-sm">
        المبلغ (USD)
        <input className="field mt-1" name="amount" type="number" min="0.001" max="1000000000" step="0.001" required inputMode="decimal" dir="ltr" />
      </label>
      <label className="text-sm">
        طريقة الاستلام
        <input className="field mt-1" name="method" maxLength={80} required placeholder="حوالة مصرفية، محفظة..." />
      </label>
      <label className="text-sm sm:col-span-2">
        بيانات الحساب / الاستلام
        <textarea className="field mt-1" name="account" minLength={3} maxLength={300} rows={3} required autoComplete="off" />
      </label>
      <p className="text-xs text-muted sm:col-span-2">يُحجز المبلغ عند إرسال الطلب. يُعاد تلقائياً إذا رُفض. لا يتم التحويل تلقائياً من المتجر.</p>
      {state?.error && <p role="alert" className="text-sm text-red-400 sm:col-span-2">{state.error}</p>}
      {state?.ok && <p role="status" className="text-sm text-emerald-400 sm:col-span-2">{state.ok}</p>}
      <button className="rounded-xl bg-acc px-4 py-3 font-bold text-white disabled:opacity-60 sm:col-span-2" disabled={pending}>
        {pending ? "جارٍ الإرسال…" : "إرسال طلب السحب"}
      </button>
    </form>
  );
}
