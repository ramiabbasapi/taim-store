import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import "./globals.css";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { BottomNav } from "@/components/BottomNav";
import { getViewer } from "@/lib/viewer";

export const metadata: Metadata = { title: "TAIM STORE", description: "شحن الألعاب والتطبيقات والأرصدة والخدمات الرقمية" };
export const viewport: Viewport = { themeColor: "#040a1f", width: "device-width", initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const theme = (await cookies()).get("theme")?.value === "light" ? "light" : "dark";
  const viewer = await getViewer();
  return (
    <html lang="ar" dir="rtl" data-theme={theme}>
      <head>
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&display=swap" />
      </head>
      <body>
        <Header theme={theme} />
        <main className="mx-auto min-h-[60vh] max-w-6xl px-4 pt-5">{children}</main>
        <Footer />
        <BottomNav loggedIn={!!viewer} />
      </body>
    </html>
  );
}
