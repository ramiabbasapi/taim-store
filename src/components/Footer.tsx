import { getSettings } from "@/lib/settings";
import { getT } from "@/lib/i18n-server";
import Link from "next/link";

export async function Footer() {
  const [s, { t, lang }] = await Promise.all([getSettings(), getT()]);
  const name = lang === "en" ? s.store_name_en || s.store_name || "TAIM STORE" : s.store_name || "TAIM STORE";
  return <footer className="store-foot">
    {(lang === "en" ? s.footer_text_en || s.footer_text_ar : s.footer_text_ar) ? <p style={{ margin: "0 0 10px" }}>{lang === "en" ? s.footer_text_en || s.footer_text_ar : s.footer_text_ar}</p> : null}
    <nav aria-label={t("روابط التذييل")} className="flex flex-wrap justify-center gap-4 mb-3 text-sm">
      <Link href="/about">{t("من نحن")}</Link>
      <Link href="/about#agents">{t("وكلاؤنا")}</Link>
      <Link href="/terms">{t("سياسة الاستخدام")}</Link>
      <Link href="/account/support">{t("الدعم والتواصل")}</Link>
    </nav>
    <p className="m-0">© {new Date().getFullYear()} {name}. {t("جميع الحقوق محفوظة.")}</p>
  </footer>;
}
