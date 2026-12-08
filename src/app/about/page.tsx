import { getSettings } from "@/lib/settings";
import { PageHead } from "@/components/shop/PageHead";

export const dynamic = "force-dynamic";
export const metadata = { title: "من نحن" };

export default async function Page() {
  const s = await getSettings();
  return (
    <div>
      <PageHead title="من نحن" icon="info" back="/" />
      <div className="prose-card">{s.about_text?.trim() || "متجر TAIM STORE لشحن الألعاب والتطبيقات والاشتراكات والخدمات الرقمية بسرعة وأمان."}</div>
    </div>
  );
}
