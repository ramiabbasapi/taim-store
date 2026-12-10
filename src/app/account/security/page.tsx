import { requireUser } from "@/lib/auth";
import { PageHead } from "@/components/shop/PageHead";
import { TotpManager } from "./TotpManager";
import { TelegramConnect } from "./TelegramConnect";
import { updateProfile, changeAccountPassword } from "./actions";

export const dynamic = "force-dynamic";

export default async function AccountSecurity({ searchParams }: { searchParams: Promise<{ mfa?: string; error?: string; saved?: string; password?: string }> }) {
  const { mfa, error, saved, password } = await searchParams;
  const { sb, user } = await requireUser();
  const [{ data: factorData }, { data: aal }, { data: profile }] = await Promise.all([
    sb.auth.mfa.listFactors(),
    sb.auth.mfa.getAuthenticatorAssuranceLevel(),
    sb.from("profiles").select("name,phone,preferred_language,preferred_theme,preferred_currency,telegram_chat_id,telegram_username").eq("id", user.id).maybeSingle(),
  ]);
  const factors = (factorData?.totp || []).map((f) => ({ id: f.id, friendly_name: f.friendly_name, status: f.status }));
  return (
    <div>
      <PageHead title="حسابي" icon="user" back="/" />
      <div className="panel">
        <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 18 }}><div aria-hidden="true" style={{ width: 64, height: 64, borderRadius: "50%", display: "grid", placeItems: "center", background: "linear-gradient(135deg,var(--accent),#7c3aed)", color: "white", fontSize: 26, fontWeight: 800 }}>{(profile?.name || user.email || "T").trim()[0]?.toUpperCase() || "T"}</div><div><h2 style={{ margin: 0 }}>البيانات الشخصية</h2><p style={{ margin: "4px 0 0", color: "var(--muted)", fontSize: 13 }}>{user.email}</p></div></div>
        {saved === "1" && <p role="status" className="mg-msg" style={{ marginBottom: 12 }}>تم حفظ بيانات حسابك بنجاح.</p>}
        {error && !error.startsWith("password-") && <p role="alert" className="mg-msg err" style={{ marginBottom: 12 }}>{error === "profile-save" ? "تعذر حفظ بيانات الحساب. تحقق من الاتصال وحاول مجدداً." : error === "invalid-name" ? "الاسم يجب أن يتكون من حرفين على الأقل." : error === "invalid-language" ? "اللغة المختارة غير صالحة." : error === "invalid-currency" ? "العملة المختارة غير مدعومة." : "حدث خطأ أثناء حفظ البيانات."}</p>}
        <form action={updateProfile} className="grid gap-3 sm:grid-cols-2 mt-3">
          <label className="text-sm">الاسم الكامل<input name="name" required minLength={2} maxLength={100} defaultValue={profile?.name || ""} className="field mt-1" /></label>
          <label className="text-sm">رقم الهاتف<input name="phone" maxLength={40} dir="ltr" defaultValue={profile?.phone || ""} className="field mt-1" placeholder="+963..." /></label>
          <label className="text-sm">عملة العرض المفضلة
            <select name="preferred_currency" defaultValue={profile?.preferred_currency || "USD"} className="field mt-1">
              <option value="USD">الدولار الأمريكي (USD)</option>
              <option value="SYP">الليرة السورية (SYP)</option>
            </select>
          </label>
          <label className="text-sm">اللغة المفضلة
            <select name="preferred_language" defaultValue={profile?.preferred_language || "ar"} className="field mt-1">
              <option value="ar">العربية</option>
              <option value="en">English</option>
            </select>
          </label>
          <button className="btn-solid sm:col-span-2">حفظ بيانات الحساب</button>
        </form>
      </div>
      <div className="panel">
        <h2>تغيير كلمة المرور</h2>
        {password === "changed" && <p role="status" className="mg-msg" style={{ marginBottom: 12 }}>تم تغيير كلمة المرور بنجاح.</p>}
        {error?.startsWith("password-") && <p role="alert" className="mg-msg err" style={{ marginBottom: 12 }}>{error === "password-current" ? "كلمة المرور الحالية غير صحيحة." : error === "password-rules" ? "كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل وتحتوي على حرف ورقم." : error === "password-mismatch" ? "تأكيد كلمة المرور غير مطابق." : error === "password-same" ? "اختر كلمة مرور مختلفة عن الحالية." : error === "password-account" ? "لا يوجد بريد إلكتروني مرتبط بهذا الحساب. استخدم استعادة كلمة المرور." : "تعذر تغيير كلمة المرور. حاول مجدداً."}</p>}
        <form action={changeAccountPassword} className="grid gap-3 mt-3">
          <label className="text-sm">كلمة المرور الحالية<input name="current_password" type="password" autoComplete="current-password" required className="field mt-1" /></label>
          <label className="text-sm">كلمة المرور الجديدة<input name="new_password" type="password" autoComplete="new-password" minLength={8} required className="field mt-1" /></label>
          <label className="text-sm">تأكيد كلمة المرور الجديدة<input name="confirm_password" type="password" autoComplete="new-password" minLength={8} required className="field mt-1" /></label>
          <button className="btn-solid">تغيير كلمة المرور</button>
        </form>
      </div>
      <div className="panel">
        <h2>ربط حساب تلغرام</h2>
        <p style={{ color: "var(--muted)", lineHeight: 1.8, margin: "8px 0 12px" }}>اربط حسابك ببوت TAIM STORE لتصلك إشعارات تأكيد الطلبات وتحديث حالتها مباشرة على تلغرام. ميزة الربط تحتاج إعداد بوت المتجر أولاً.</p>
        <TelegramConnect linked={Boolean(profile?.telegram_chat_id)} username={profile?.telegram_username || null} botUsername={(process.env.TELEGRAM_BOT_USERNAME || "taim_store_2026_bot").replace(/^@/, "")} />
      </div>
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
