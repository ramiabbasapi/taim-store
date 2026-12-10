"use client";

import { useActionState } from "react";
import { giftUserBalance, type GiftBalanceState } from "./actions";

export function GiftBalanceForm({ userId, idempotencyKey }: { userId: string; idempotencyKey: string }) {
  const [state, action, pending] = useActionState<GiftBalanceState, FormData>(giftUserBalance, undefined);

  return (
    <form action={action} className="grid gap-2 rounded-xl border border-violet-400/25 bg-violet-500/5 p-3">
      <input type="hidden" name="user_id" value={userId} />
      <input type="hidden" name="idempotency_key" value={idempotencyKey} />
      <div>
        <b className="text-sm">🎁 إهداء رصيد للمستخدم</b>
        <p className="text-xs text-muted">أدخل قيمة الهدية بالدولار USD؛ ستظهر للمستخدم تلقائياً بعملة حسابه.</p>
      </div>
      <label className="grid gap-1 text-xs text-muted">
        مبلغ الهدية (USD)
        <input name="amount_usd" type="number" min="0.01" max="1000000" step="0.01" required placeholder="مثال: 10.00" className="field" disabled={pending || Boolean(state?.ok)} />
      </label>
      <label className="grid gap-1 text-xs text-muted">
        ملاحظة الهدية (اختيارية)
        <input name="note" type="text" maxLength={500} placeholder="هدية من إدارة TAIM STORE 🎁" className="field" disabled={pending || Boolean(state?.ok)} />
      </label>
      <button type="submit" disabled={pending || Boolean(state?.ok)} className="rounded-xl bg-violet-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-60">
        {pending ? "جارٍ إضافة الهدية..." : state?.ok ? "تمت إضافة الهدية" : "إضافة الهدية إلى المحفظة"}
      </button>
      {state?.error && <p role="alert" className="text-sm text-red-400">{state.error}</p>}
      {state?.ok && <p role="status" className="text-sm text-emerald-400">{state.ok}</p>}
    </form>
  );
}
