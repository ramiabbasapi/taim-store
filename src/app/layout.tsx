import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import "./globals.css";
import "./storefront.css";
import { PWARegister } from "@/components/PWARegister";
import { IdleSessionGuard } from "@/components/IdleSessionGuard";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { BottomNav } from "@/components/BottomNav";
import { StorefrontSidebar } from "@/components/StorefrontSidebar";
import { FloatingMenu } from "@/components/FloatingMenu";
import { NoticeModal } from "@/components/NoticeModal";
import { NotificationLiveRefresh } from "@/components/NotificationLiveRefresh";
import { signOut } from "@/app/(auth)/actions";
import { setLang } from "@/app/lang-action";
import { I18nProvider } from "@/components/I18n";
import { getLang } from "@/lib/i18n-server";
import { contactLinks, getSettings, safeUrl } from "@/lib/settings";
import { getSypRate } from "@/lib/shop";
import { getViewer } from "@/lib/viewer";

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getSettings();
  const favicon = safeUrl(settings.favicon_url);
  return {
    title: settings.seo_title || settings.store_name || "TAIM STORE",
    description: settings.seo_description || settings.store_description_ar || "شحن الألعاب والتطبيقات والأرصدة والخدمات الرقمية",
    ...(favicon ? { icons: { icon: favicon } } : {}),
  };
}
export const viewport: Viewport = { themeColor: "#050817", width: "device-width", initialScale: 1 };

function isAuthRoute(path: string) { return ["/login", "/register", "/forgot-password", "/reset-password"].some((p) => path === p || path.startsWith(p + "/")); }

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const settings = await getSettings();
  const lang = await getLang();
  const theme = "dark" as const;
  const pathname = (await headers()).get("x-pathname") || "/";
  const isAdminRoute = pathname === "/admin" || pathname.startsWith("/admin/");
  const bare = isAdminRoute || isAuthRoute(pathname);
  const [viewer, rate] = bare ? [null, 0] : await Promise.all([getViewer(), getSypRate()]);
  const sessionViewer = viewer || (isAdminRoute ? await getViewer() : null);
  const { whatsapp, telegram } = contactLinks(settings);
  return (
    <html lang={lang} dir={lang === "en" ? "ltr" : "rtl"} data-theme={theme}>
      <head>
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&display=swap" />
      </head>
      <body>
        <PWARegister />
        <IdleSessionGuard enabled={!!sessionViewer} />
        {sessionViewer && <NotificationLiveRefresh userId={sessionViewer.id} />}
        <I18nProvider lang={lang}>{bare ? children : <>
          <div className={viewer ? "shell member-shell" : "shell guest-shell"}>
            {viewer && <StorefrontSidebar
              viewer={viewer ? { name: viewer.name, balance: viewer.balance, vip: viewer.vip, isAdmin: viewer.isAdmin, currency: viewer.currency } : null}
              storeName={lang === "en" ? settings.store_name_en || "TAIM STORE" : settings.store_name || "TAIM STORE"} logoUrl={safeUrl(settings.logo_url)} rate={rate}
              whatsapp={whatsapp} telegram={telegram} signOutAction={signOut} langAction={setLang} />}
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
