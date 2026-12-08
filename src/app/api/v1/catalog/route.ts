import { authenticateMerchantRequest, apiError } from "@/lib/merchant-api";
import { supabaseAdmin } from "@/lib/supabase/admin";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  const auth = await authenticateMerchantRequest(request, "catalog.read");
  if (!auth.ok) return apiError(auth.error, auth.status);
  const admin = supabaseAdmin();
  const { data, error } = await admin.from("products")
    .select("id,name,name_en,category_id,unit,unit_price,min_qty,max_qty,short_description_ar,short_description_en,delivery_type")
    .eq("active", true).eq("is_archived", false).order("sort").limit(200);
  if (error) return apiError("temporarily_unavailable", 503);
  return Response.json({ data: data || [], meta: { limit: 200 } }, { headers: { "Cache-Control": "no-store" } });
}
