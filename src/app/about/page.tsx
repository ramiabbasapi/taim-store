import { getSettings } from "@/lib/settings";
import { getT } from "@/lib/i18n-server";
import { PageHead } from "@/components/shop/PageHead";

export const dynamic = "force-dynamic";
export const metadata = { title: "من نحن" };

export default async function Page() {
  const [s, { t }] = await Promise.all([getSettings(), getT()]);
  return (
    <div>
      <PageHead title={t("من نحن")} icon="info" back="/" />
      <div className="prose-card">{s.about_text?.trim() || t("متجر TAIM STORE لشحن الألعاب والتطبيقات والاشتراكات والخدمات الرقمية بسرعة وأمان.")}</div>
    </div>
  );
}
