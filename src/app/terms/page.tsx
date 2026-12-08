import { getSettings } from "@/lib/settings";
import { getT } from "@/lib/i18n-server";
import { PageHead } from "@/components/shop/PageHead";

export const dynamic = "force-dynamic";
export const metadata = { title: "سياسة الاستخدام" };

export default async function Page() {
  const [s, { t }] = await Promise.all([getSettings(), getT()]);
  return (
    <div>
      <PageHead title={t("سياسة الاستخدام")} icon="doc" back="/" />
      <div className="prose-card">{s.terms_text?.trim() || t("باستخدامك المتجر فإنك توافق على الالتزام بشروط الاستخدام. تُضاف السياسة الكاملة من لوحة الإدارة (إعدادات المتجر).")}</div>
    </div>
  );
}
