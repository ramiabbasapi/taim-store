"use client";
import { useActionState, useState } from "react";
import { placeOrder } from "@/app/products/actions";
import { Button, Field, Notice } from "@/components/ui";

type Variant = { id: number; name_ar: string; price: number };
type P = { id: number; unit: string; unit_price: number; min_qty: number; max_qty: number; target_label: string | null };

export function OrderForm({ p, variants, idem }: { p: P; variants: Variant[]; idem: string }) {
  const [state, run, pending] = useActionState(placeOrder, undefined);
  const [variant, setVariant] = useState<number | "">(variants[0]?.id ?? "");
  const [qty, setQty] = useState(variants.length ? 1 : p.min_qty);
  const v = variants.find((x) => x.id === variant);
  const total = v ? v.price * qty : p.unit_price * qty;
  return (
    <form action={run} className="space-y-4">
      <input type="hidden" name="product" value={p.id} />
      <input type="hidden" name="idem" value={idem} />
      {variants.length > 0 && (
        <fieldset className="grid gap-2 sm:grid-cols-2">
          <legend className="mb-1 text-sm text-muted">اختر الباقة</legend>
          {variants.map((x) => (
            <label key={x.id} className={`cursor-pointer rounded-xl border-[1.5px] px-4 py-3 ${variant === x.id ? "border-acc" : "border-line"}`}>
              <input type="radio" name="variant" value={x.id} checked={variant === x.id} onChange={() => setVariant(x.id)} className="sr-only" />
              {x.name_ar} — {x.price} $
            </label>
          ))}
        </fieldset>
      )}
      <Field label={p.target_label ?? "المعرّف"} name="target" required dir="ltr" />
      <Field label={variants.length ? "العدد" : `الكمية (${p.unit})`} name="qty" type="number" inputMode="numeric"
        min={variants.length ? 1 : p.min_qty} max={variants.length ? 100 : p.max_qty} value={qty} onChange={(e) => setQty(Number(e.target.value))} required />
      <p className="text-muted">الإجمالي التقريبي: <b className="text-acc">{total.toFixed(3)} $</b> <span className="text-xs">(يُحسب السعر النهائي على الخادم)</span></p>
      {state?.error && <Notice kind="err">{state.error}</Notice>}
      <Button disabled={pending} className="w-full">{pending ? "جارٍ إرسال الطلب…" : "اشترِ الآن"}</Button>
    </form>
  );
}
