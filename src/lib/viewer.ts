import "server-only";
import { cache } from "react";
import { supabaseServer } from "@/lib/supabase/server";

/** المستخدم الحالي + رصيده (استعلام واحد لكل طلب، يُشارَك بين الهيدر والقائمة الجانبية وباقي المكونات). */
export const getViewer = cache(async () => {
  try {
    const sb = await supabaseServer();
    const { data: { user } } = await sb.auth.getUser();
    if (!user) return null;
    const [{ data: p }, { count }] = await Promise.all([
      sb.from("profiles").select("balance,name,vip_level,is_admin,preferred_currency").eq("id", user.id).single(),
      sb.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null),
    ]);
    return {
      id: user.id,
      name: (p?.name as string | undefined) ?? "",
      balance: p ? Number(p.balance) : 0,
      currency: p?.preferred_currency === "SYP" ? "SYP" as const : "USD" as const,
      vip: p?.vip_level != null ? Number(p.vip_level) : 1,
      isAdmin: p?.is_admin === true,
      unread: count ?? 0,
    };
  } catch { return null; }
});
