import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { supabaseAdmin } from "@/lib/supabase/admin";

export type MerchantScope = "catalog.read" | "orders.read";
export type MerchantKey = { id: string; user_id: string; scopes: MerchantScope[] };

export async function authenticateMerchantRequest(request: Request, requiredScope: MerchantScope) {
  const header = request.headers.get("authorization") || "";
  const match = /^Bearer (taim_[a-f0-9]{12}\.[A-Za-z0-9_-]{32,})$/.exec(header);
  if (!match) return { ok: false as const, status: 401, error: "invalid_api_key" };
  const token = match[1];
  const [prefix, secret] = token.split(".");
  const hash = createHash("sha256").update(secret).digest("hex");
  const admin = supabaseAdmin();
  const { data: row } = await admin.from("merchant_api_keys")
    .select("id,user_id,secret_hash,scopes,active,expires_at")
    .eq("key_prefix", prefix).eq("active", true).maybeSingle();
  if (!row || (row.expires_at && new Date(row.expires_at).getTime() <= Date.now()))
    return { ok: false as const, status: 401, error: "invalid_api_key" };
  const expected = Buffer.from(String(row.secret_hash), "hex");
  const actual = Buffer.from(hash, "hex");
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual))
    return { ok: false as const, status: 401, error: "invalid_api_key" };
  const { data: profile } = await admin.from("profiles").select("banned,frozen").eq("id", row.user_id).maybeSingle();
  if (!profile || profile.banned || profile.frozen) return { ok: false as const, status: 403, error: "account_unavailable" };
  const scopes = (row.scopes || []) as MerchantScope[];
  if (!scopes.includes(requiredScope)) return { ok: false as const, status: 403, error: "insufficient_scope" };
  const { data: allowed, error } = await admin.rpc("consume_merchant_api_quota", { p_key: row.id, p_limit: 60 });
  if (error || allowed !== true) return { ok: false as const, status: 429, error: "rate_limit_exceeded" };
  return { ok: true as const, key: { id: row.id, user_id: row.user_id, scopes } satisfies MerchantKey };
}

export function apiError(error: string, status: number) {
  return Response.json({ error: { code: error } }, { status, headers: { "Cache-Control": "no-store" } });
}
