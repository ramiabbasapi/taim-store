import "server-only";
import { cookies } from "next/headers";
import { tr, type Lang } from "@/lib/i18n";

export async function getLang(): Promise<Lang> {
  return (await cookies()).get("lang")?.value === "en" ? "en" : "ar";
}
export async function getT() {
  const lang = await getLang();
  return { lang, t: (s: string) => tr(lang, s) };
}
