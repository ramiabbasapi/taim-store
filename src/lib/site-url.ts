import "server-only";
import { headers } from "next/headers";

/**
 * عنوان الموقع الحقيقي (مثال: https://taim.store) يُستخدم داخل روابط الإيميلات.
 * الأفضل ضبط SITE_URL في Railway، وإلا نستنتجه من ترويسات الطلب نفسه
 * (بهذا لا يعود الرابط أبداً إلى localhost:3000 في الإنتاج).
 */
export async function getSiteUrl(): Promise<string> {
  const fixed = process.env.SITE_URL ?? process.env.NEXT_PUBLIC_SITE_URL;
  if (fixed) return fixed.replace(/\/+$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (!host) return "http://localhost:3000";
  const proto = (h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https")).split(",")[0].trim();
  return `${proto}://${host}`;
}
