import "server-only";
import { createClient } from "@supabase/supabase-js";
import { publicEnv, serviceKey } from "@/lib/env";

/** عميل service_role — يتجاوز RLS. للخادم فقط (محولات المزودين، webhooks، حجز الأكواد). */
export function supabaseAdmin() {
  return createClient(publicEnv().NEXT_PUBLIC_SUPABASE_URL, serviceKey(), { auth: { persistSession: false } });
}
