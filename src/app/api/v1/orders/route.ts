import { authenticateMerchantRequest, apiError } from "@/lib/merchant-api";
import { supabaseAdmin } from "@/lib/supabase/admin";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  const auth = await authenticateMerchantRequest(request, "orders.read");
  if (!auth.ok) return apiError(auth.error, auth.status);
  const url = new URL(request.url);
  const limit = Math.min(50, Math.max(1, Number(url.searchParams.get("limit") || 20) || 20));
  const admin = supabaseAdmin();
  const { data, error } = await admin.from("orders")
    .select("id,order_no,product_name,qty,status,created_at,updated_at")
    .eq("user_id", auth.key.user_id).order("created_at", { ascending: false }).limit(limit);
  if (error) return apiError("temporarily_unavailable", 503);
  return Response.json({ data: data || [], meta: { limit } }, { headers: { "Cache-Control": "no-store" } });
}
