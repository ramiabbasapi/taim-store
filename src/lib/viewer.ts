import "server-only";
import { cache } from "react";
import { supabaseServer } from "@/lib/supabase/server";

/** المستخدم الحالي + الرصيد والصلاحية الإدارية في طلب واحد مشترك بين المكونات. */
export const getViewer = cache(async () => {
  try {
    const sb = await supabaseServer();
    const { data: { user } } = await sb.auth.getUser();
    if (!user) return null;
    const [{ data: p }, { data: canAdmin }] = await Promise.all([
      sb.from("profiles").select("balance,name").eq("id", user.id).single(),
      sb.rpc("has_permission", { p: "settings.manage" }),
    ]);
    return { id: user.id, name: (p?.name as string | undefined) ?? "", balance: p ? Number(p.balance) : 0, canAdmin: canAdmin === true };
  } catch { return null; }
});
