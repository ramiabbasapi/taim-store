import type { MetadataRoute } from "next";
import { getSettings } from "@/lib/settings";

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const s = await getSettings();
  const name = s.store_name_en || s.store_name || "TAIM STORE";
  return {
    name, short_name: name.slice(0, 12), description: s.store_description_ar || "شحن الألعاب والتطبيقات والخدمات الرقمية",
    start_url: "/", scope: "/", display: "standalone", dir: "rtl", lang: "ar",
    background_color: "#06051a", theme_color: "#06051a",
    icons: [
      { src: "/pwa-icon/192", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/pwa-icon/512", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/pwa-icon/512", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
