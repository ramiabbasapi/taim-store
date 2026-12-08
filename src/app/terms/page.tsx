import { getSettings } from "@/lib/settings";
import { PageHead } from "@/components/shop/PageHead";

export const dynamic = "force-dynamic";
export const metadata = { title: "سياسة الاستخدام" };

export default async function Page() {
  const s = await getSettings();
  return (
    <div>
      <PageHead title="سياسة الاستخدام" icon="doc" back="/" />
      <div className="prose-card">{s.terms_text?.trim() || "باستخدامك المتجر فإنك توافق على الالتزام بشروط الاستخدام. تُضاف السياسة الكاملة من لوحة الإدارة (إعدادات المتجر)."}</div>
    </div>
  );
}
