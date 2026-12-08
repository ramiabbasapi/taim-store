"use server";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase/server";

/** تبديل المفضلة. RLS تضمن أن المستخدم لا يلمس إلا صفوفه، والتحقق من الرقم هنا لرفض أي مدخل غريب. */
export async function toggleFavorite(productId: number): Promise<{ ok: boolean; on?: boolean }> {
  const id = z.number().int().positive().safeParse(productId);
  if (!id.success) return { ok: false };
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return { ok: false };
  const { data: ex, error: e1 } = await sb.from("favorites").select("product_id").eq("product_id", id.data).maybeSingle();
  if (e1) return { ok: false };
  if (ex) {
    const { error } = await sb.from("favorites").delete().eq("product_id", id.data).eq("user_id", user.id);
    return error ? { ok: false } : { ok: true, on: false };
  }
  const { error } = await sb.from("favorites").insert({ user_id: user.id, product_id: id.data });
  return error ? { ok: false } : { ok: true, on: true };
}
