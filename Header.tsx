import Link from "next/link";
import { signOut } from "@/app/(auth)/actions";
import { ThemeToggle } from "@/components/ThemeToggle";
import { getViewer } from "@/lib/viewer";
import { getSettings } from "@/lib/settings";

export async function Header({ theme }: { theme: "dark" | "light" }) {
  const [viewer, settings] = await Promise.all([getViewer(), getSettings()]);
  return <header className="store-topbar" dir="rtl">
    <div className="topbar-greeting"><span className="topbar-kicker">مرحباً بك في</span><b>{settings.store_name || "TAIM STORE"}</b><small>وجهتك للخدمات الرقمية والشحن الإلكتروني</small></div>
    <form action="/products" className="topbar-search"><input name="q" type="search" placeholder="ابحث عن لعبة أو خدمة..." aria-label="بحث عن منتج"/><button aria-label="بحث">⌕</button></form>
    <div className="topbar-actions"><ThemeToggle initial={theme}/>{viewer ? <><Link className="topbar-wallet" href="/account/wallet">＋ <span>{new Intl.NumberFormat("ar",{maximumFractionDigits:2}).format(viewer.balance)} ر.س</span></Link><form action={signOut}><button className="topbar-icon" aria-label="تسجيل الخروج" title="تسجيل الخروج">↪</button></form></> : <><Link className="topbar-login" href="/login">تسجيل الدخول</Link><Link className="topbar-register" href="/register">حساب جديد</Link></>}</div>
  </header>;
}
