import { requireUser } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase/admin";
import KeyManager from "./KeyManager";
export const dynamic = "force-dynamic";
export default async function DeveloperPage() {
  const { user } = await requireUser();
  const admin = supabaseAdmin();
  const { data } = await admin.from("merchant_api_keys").select("id,label,key_prefix,scopes,active,created_at,last_used_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(30);
  return <main className="space-y-5 py-6" dir="rtl"><header><p className="text-sm text-acc">TAIM STORE / DEVELOPER</p><h1 className="text-3xl font-bold">تكامل API</h1><p className="mt-2 text-sm text-muted">أنشئ مفاتيح خاصة بتكاملاتك الخارجية، وألغِ أي مفتاح لم تعد تستخدمه.</p></header><KeyManager keys={data||[]}/><section className="rounded-3xl border-[1.5px] border-line bg-panel p-4 space-y-2"><h2 className="font-bold">نقاط الاتصال</h2><p className="text-sm" dir="ltr">GET /api/v1/catalog</p><p className="text-sm" dir="ltr">GET /api/v1/orders?limit=20</p><p className="text-xs text-muted">تُرسل قيمة المفتاح في Authorization: Bearer. الحد الافتراضي 60 طلباً في الدقيقة لكل مفتاح.</p></section></main>;
}
