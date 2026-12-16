import type { Metadata } from "next";
import { TaimAuthPortal } from "@/components/TaimAuthPortal";
import { getSettings, safeUrl } from "@/lib/settings";

export const metadata: Metadata = { title: "إنشاء حساب | TAIM STORE" };

export default async function Page() { const settings = await getSettings(); return <TaimAuthPortal initialMode="register" logoUrl={safeUrl(settings.logo_url)} />; }
