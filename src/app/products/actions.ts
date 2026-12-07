"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase/server";
import { dbMessage } from "@/lib/errors";

export type OrderState = { error?: string } | undefined;

const schema = z.object({
  product: z.coerce.number().int().positive(),
  variant: z.preprocess((v) => (v === "" || v == null ? null : v), z.coerce.number().int().positive().nullable()),
  target: z.string().trim().min(1, "أدخل المعرّف أو الرقم").max(64),
  qty: z.coerce.number().int().positive().max(1_000_000),
  idem: z.string().min(8).max(100),
  currency: z.enum(["USD", "SYP"]).default("USD"),
});

/** السعر لا يُرسَل من المتصفح أبداً: يُحسب داخل place_order_v2 في قاعدة البيانات. */
export async function placeOrder(_: OrderState, fd: FormData): Promise<OrderState> {
  const r = schema.safeParse(Object.fromEntries(fd));
  if (!r.success) return { error: r.error.issues[0]?.message ?? "بيانات غير صالحة" };
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect(`/login?next=/products/${r.data.product}`);
  const { data, error } = await sb.rpc("place_order_v3", {
    p_product: r.data.product, p_variant: r.data.variant, p_target: r.data.target, p_qty: r.data.qty,
    p_idem: r.data.idem, p_currency: r.data.currency,
  });
  if (error) return { error: dbMessage(error) };
  redirect(`/account/orders?new=${data}`);
}
