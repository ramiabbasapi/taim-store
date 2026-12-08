import "server-only";
import { cache } from "react";
import { supabaseServer } from "@/lib/supabase/server";

/** إعدادات الموقع (جدول settings). لا أسرار هنا أبداً. */
export const getSettings = cache(async (): Promise<Record<string, string>> => {
  try {
    const sb = await supabaseServer();
    const { data } = await sb.from("settings").select("key,value");
    return Object.fromEntries((data ?? []).map((r) => [r.key as string, r.value as string]));
  } catch { return {}; }
});

/** يقبل http/https فقط (يمنع javascript: وغيره) */
export function safeUrl(v?: string): string | null {
  if (!v) return null;
  try { const u = new URL(v); return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null; } catch { return null; }
}

/** روابط التواصل من الإعدادات (واتساب/تيليجرام) بصيغة https آمنة، أو null إن لم تُضبط. */
export function contactLinks(s: Record<string, string>): { whatsapp: string | null; telegram: string | null } {
  const wa = s.whatsapp?.trim();
  const tg = s.telegram?.trim();
  const whatsapp = wa ? (safeUrl(wa) ?? (wa.replace(/\D/g, "") ? `https://wa.me/${wa.replace(/\D/g, "")}` : null)) : null;
  const telegram = tg ? (safeUrl(tg) ?? (tg.replace(/^@/, "").replace(/[^\w]/g, "") ? `https://t.me/${tg.replace(/^@/, "").replace(/[^\w]/g, "")}` : null)) : null;
  return { whatsapp, telegram };
}
