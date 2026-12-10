import type { Metadata, Viewport } from "next";
import type { CSSProperties } from "react";
import { cookies, headers } from "next/headers";
import "./globals.css";
import "./storefront.css";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { BottomNav } from "@/components/BottomNav";
import { StorefrontSidebar } from "@/components/StorefrontSidebar";
import { FloatingMenu } from "@/components/FloatingMenu";
import { NoticeModal } from "@/components/NoticeModal";
import { signInWithGoogle, signOut } from "@/app/(auth)/actions";
import { setLang } from "@/app/lang-action";
import { I18nProvider } from "@/components/I18n";
import { getLang } from "@/lib/i18n-server";
import { contactLinks, getSettings, safeUrl } from "@/lib/settings";
import { getSypRate } from "@/lib/shop";
import { getViewer } from "@/lib/viewer";
import { supabaseServer } from "@/lib/supabase/server";
import { hasPublicSupabaseEnv } from "@/lib/env";

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getSettings();
  return {
    title: settings.seo_title || settings.store_name || "TAIM STORE",
    description: settings.seo_description || settings.store_description_ar || "شحن الألعاب والتطبيقات والأرصدة والخدمات الرقمية",
  };
}
export const viewport: Viewport = { themeColor: "#050817", width: "device-width", initialScale: 1 };

function isAuthRoute(path: string) { return ["/login", "/register", "/forgot-password", "/reset-password"].some((p) => path === p || path.startsWith(p + "/")); }

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const cookieStore = await cookies();
  const settings = await getSettings();
  const lang = await getLang();
  const theme = "dark" as const;
  void cookieStore;
  const themeVars = {
    "--bg": "#080B16",
    "--panel": "#11182B",
    "--panel2": "#0D1222",
    "--line": "#222D46",
    "--ink": "#FFFFFF",
    "--muted": "#A8B1C5",
    "--acc": "#7C3AED",
    "--acc2": "#2563EB",
  } as CSSProperties;
  const pathname = (await headers()).get("x-pathname") || "/";
  const isAdminRoute = pathname === "/admin" || pathname.startsWith("/admin/");
  const bare = isAdminRoute || isAuthRoute(pathname);
  const [viewer, rate, categories] = bare
    ? [null, 0, []]
    : await Promise.all([
        getViewer(),
        getSypRate(),
        (async () => {
          if (!hasPublicSupabaseEnv()) return [];
          const sb = await supabaseServer();
          const { data } = await sb.from("categories").select("id,title,title_en,emoji").eq("active", true).is("parent_id", null).order("sort").limit(8);
          return (data ?? []).map((category) => ({
            id: Number(category.id),
            title: lang === "en" && category.title_en ? String(category.title_en) : String(category.title),
            emoji: typeof category.emoji === "string" ? category.emoji : null,
          }));
        })(),
      ]);
  const { whatsapp, telegram } = contactLinks(settings);
  return (
    <html lang={lang} dir={lang === "en" ? "ltr" : "rtl"} data-theme={theme} style={themeVars}>
      <head>
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&display=swap" />
      </head>
      <body>
        <I18nProvider lang={lang}>{bare ? children : <>
          <div className="shell">
            <StorefrontSidebar
              viewer={viewer ? { name: viewer.name, balance: viewer.balance, vip: viewer.vip } : null}
              storeName={settings.store_name || "TAIM STORE"} logoUrl={safeUrl(settings.logo_url)} rate={rate} theme={theme}
              whatsapp={whatsapp} telegram={telegram} googleAction={signInWithGoogle} signOutAction={signOut} langAction={setLang} categories={categories} />
            <div className="shell-main">
              <Header />
              <main className="store-main">{children}<Footer /></main>
            </div>
          </div>
          <FloatingMenu whatsapp={whatsapp} telegram={telegram} />
          <BottomNav loggedIn={!!viewer} telegram={telegram} />
          {settings.popup_notice?.trim() && <NoticeModal text={settings.popup_notice.trim()} />}
        </>}</I18nProvider>
      </body>
    </html>
  );
}
