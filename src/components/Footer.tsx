import { getSettings } from "@/lib/settings";
import { getT } from "@/lib/i18n-server";

export async function Footer() {
  const [s, { t }] = await Promise.all([getSettings(), getT()]);
  const name = s.store_name_en || s.store_name || "TAIM STORE";
  return <footer className="store-foot">{s.footer_text_ar ? <p style={{ margin: "0 0 6px" }}>{s.footer_text_ar}</p> : null}© {new Date().getFullYear()} {name}. {t("جميع الحقوق محفوظة.")}</footer>;
}
