import { EN } from "@/lib/i18n-en";

/**
 * ترجمة بسيطة: النص العربي نفسه هو المفتاح. إن لم توجد ترجمة إنجليزية له يبقى عربياً (لا يظهر مفتاح فارغ أبداً).
 * لإضافة ترجمة: أضف السطر في lib/i18n-en.ts.
 */
export type Lang = "ar" | "en";
export const tr = (lang: Lang, s: string): string => (lang === "en" ? EN[s] ?? s : s);
/** اختر الحقل الإنجليزي من قاعدة البيانات عند الإنجليزية إن وُجد، وإلا العربي. */
export const pick = (lang: Lang, ar: string | null | undefined, en: string | null | undefined): string => (lang === "en" && en && en.trim() ? en : ar ?? "");
