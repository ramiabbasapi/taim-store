import { supabaseAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/** Readiness probe: verifies credentials and a lightweight round-trip to Supabase.
 * Returns no schema, credential, or provider details to unauthenticated callers.
 */
export async function GET() {
  try {
    const admin = supabaseAdmin();
    const { error } = await admin.from("settings").select("key").limit(1);
    if (error) {
      return Response.json(
        { ok: false, status: "not_ready", dependency: "database" },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }
    return Response.json(
      { ok: true, status: "ready", checks: { database: "ok" } },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json(
      { ok: false, status: "not_ready", dependency: "configuration_or_database" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
