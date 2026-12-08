import { requireUser } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { PageHead } from "@/components/shop/PageHead";
import KeyManager from "./KeyManager";

export const dynamic = "force-dynamic";

export default async function DeveloperPage() {
  const { user } = await requireUser();
  const admin = supabaseAdmin();
  const { data } = await admin.from("merchant_api_keys").select("id,label,key_prefix,scopes,active,created_at,last_used_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(30);
  return (
    <div>
      <PageHead title="ربط API" icon="key" back="/" />
      <p style={{ margin: "-4px 0 16px", fontSize: 13.5, color: "var(--muted)" }}>أنشئ مفاتيح خاصة بتكاملاتك الخارجية، وألغِ أي مفتاح لم تعد تستخدمه.</p>
      <KeyManager keys={data || []} />
      <div className="panel" style={{ marginTop: 16 }}>
        <h2>نقاط الاتصال</h2>
        <p dir="ltr" style={{ margin: "6px 0", fontSize: 14 }}>GET /api/v1/catalog</p>
        <p dir="ltr" style={{ margin: "6px 0", fontSize: 14 }}>GET /api/v1/orders?limit=20</p>
        <p className="sub" style={{ margin: "8px 0 0", fontSize: 12 }}>تُرسل قيمة المفتاح في Authorization: Bearer. الحد الافتراضي 60 طلباً في الدقيقة لكل مفتاح.</p>
      </div>
    </div>
  );
}
