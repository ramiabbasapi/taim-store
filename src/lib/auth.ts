import "server-only";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";

export async function requireUser() {
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect("/login");
  return { sb, user };
}

/** التحقق من الصلاحية داخل قاعدة البيانات نفسها (has_permission) — لا يعتمد على ما يرسله المتصفح. */
export async function requirePermission(code: string) {
  const { sb, user } = await requireUser();
  const { data, error } = await sb.rpc("has_permission", { p: code });
  if (error || data !== true) redirect("/");
  return { sb, user };
}
