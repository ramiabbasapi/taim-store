import "server-only";
import { cache } from "react";
import { supabaseServer } from "@/lib/supabase/server";

/** المستخدم الحالي + رصيده (استعلام واحد لكل طلب، يُشارَك بين الهيدر وباقي المكونات). */
export const getViewer = cache(async () => {
  try {
    const sb = await supabaseServer();
    const { data: { user } } = await sb.auth.getUser();
    if (!user) return null;
    const { data: p } = await sb.from("profiles").select("balance,name").eq("id", user.id).single();
    return { id: user.id, name: (p?.name as string | undefined) ?? "", balance: p ? Number(p.balance) : 0 };
  } catch { return null; }
});
