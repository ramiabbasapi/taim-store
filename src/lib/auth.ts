import "server-only";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";

export async function requireUser() {
  let sb: Awaited<ReturnType<typeof supabaseServer>>;
  try {
    sb = await supabaseServer();
  } catch {
    redirect("/login");
  }
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect("/login");
  return { sb, user };
}

/** التحقق من الصلاحية داخل قاعدة البيانات نفسها (has_permission) — لا يعتمد على ما يرسله المتصفح. */
export async function requirePermission(code: string) {
  const { sb, user } = await requireUser();
  const { data: profile } = await sb.from("profiles").select("is_admin,banned").eq("id", user.id).maybeSingle();
  const isSuperAdmin = profile?.is_admin === true && profile?.banned !== true;
  if (!isSuperAdmin) {
    const { data, error } = await sb.rpc("has_permission", { p_code: code });
    if (error || data !== true) redirect("/");
  }
  // If this staff account enrolled a verified TOTP factor, require an aal2 session for every protected admin action.
  const [{ data: factors, error: factorsError }, { data: assurance, error: assuranceError }] = await Promise.all([
    sb.auth.mfa.listFactors(),
    sb.auth.mfa.getAuthenticatorAssuranceLevel(),
  ]);
  // Fail closed if Auth cannot confirm the user's MFA state.
  if (factorsError || assuranceError) redirect("/account/security?mfa=check");
  const hasVerifiedTotp = (factors?.totp || []).some((factor) => factor.status === "verified");
  if (hasVerifiedTotp && assurance?.currentLevel !== "aal2") redirect("/account/security?mfa=required");
  return { sb, user };
}
