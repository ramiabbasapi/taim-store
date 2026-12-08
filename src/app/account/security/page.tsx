import { requireUser } from "@/lib/auth";
import { PageHead } from "@/components/shop/PageHead";
import { TotpManager } from "./TotpManager";

export const dynamic = "force-dynamic";

export default async function AccountSecurity({ searchParams }: { searchParams: Promise<{ mfa?: string }> }) {
  const { mfa } = await searchParams;
  const { sb } = await requireUser();
  const [{ data: factorData }, { data: aal }] = await Promise.all([sb.auth.mfa.listFactors(), sb.auth.mfa.getAuthenticatorAssuranceLevel()]);
  const factors = (factorData?.totp || []).map((f) => ({ id: f.id, friendly_name: f.friendly_name, status: f.status }));
  return (
    <div>
      <PageHead title="الحماية" icon="shield" back="/" />
      <div className="panel">
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 8, marginBottom: 12 }}>
          <h2 style={{ margin: 0 }}>المصادقة الثنائية (TOTP)</h2>
          <span className="st">مستوى الجلسة: {aal?.currentLevel || "—"}</span>
        </div>
        {mfa === "required" && <p role="alert" className="mg-msg err" style={{ marginBottom: 12 }}>أدخل رمز تطبيق المصادقة لرفع مستوى الجلسة وإكمال الوصول إلى لوحة الإدارة.</p>}
        {mfa === "check" && <p role="alert" className="mg-msg err" style={{ marginBottom: 12 }}>تعذر التحقق من حالة المصادقة الثنائية حالياً. حاول تحديث الصفحة أو تسجيل الدخول مجدداً.</p>}
        <TotpManager factors={factors} currentLevel={aal?.currentLevel || null} />
      </div>
      <div className="panel">
        <h2>نصائح أمنية</h2>
        <ul style={{ margin: "8px 0 0", paddingInlineStart: 20, lineHeight: 2, color: "var(--muted)", fontSize: 13.5 }}>
          <li>لا تشارك رمز التحقق أو المفتاح السري مع أي شخص.</li>
          <li>احتفظ بإمكانية الوصول إلى تطبيق المصادقة قبل تغيير الهاتف.</li>
          <li>استخدم كلمة مرور فريدة ولا تحفظ مفاتيح API في إعدادات المتجر.</li>
        </ul>
      </div>
    </div>
  );
}
