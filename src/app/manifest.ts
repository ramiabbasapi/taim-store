import type { MetadataRoute } from "next";
import { getSettings } from "@/lib/settings";

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const s = await getSettings();
  const name = s.store_name_en || s.store_name || "TAIM STORE";
  return {
    id: "/",
    name,
    short_name: "TAIM STORE",
    description: s.store_description_ar || "شحن الألعاب والتطبيقات والخدمات الرقمية",
    start_url: "/",
    scope: "/",
    display: "standalone",
    display_override: ["standalone", "minimal-ui"],
    dir: "rtl",
    lang: "ar",
    background_color: "#080b18",
    theme_color: "#080b18",
    prefer_related_applications: false,
    icons: [
      { src: "/pwa-icon/192?v=3", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/pwa-icon/512?v=3", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/pwa-icon/512?v=3", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
