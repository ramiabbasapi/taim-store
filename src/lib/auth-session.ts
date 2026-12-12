import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/** Records the verified Supabase session as the only session allowed for this account. */
export async function registerCurrentUserSession(sb: SupabaseClient): Promise<boolean> {
  const { data, error } = await sb.auth.getClaims();
  if (error || !data?.claims) return false;

  const userId = data.claims.sub;
  const sessionId = data.claims.session_id;
  if (typeof userId !== "string" || typeof sessionId !== "string") return false;

  const { error: saveError } = await sb
    .from("user_active_sessions")
    .upsert({ user_id: userId, session_id: sessionId, updated_at: new Date().toISOString() }, { onConflict: "user_id" });

  return !saveError;
}
