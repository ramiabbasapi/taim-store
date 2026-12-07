"use client";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useState } from "react";

const mainLinks = [
  ["/", "⌂", "الرئيسية"], ["/products", "▦", "كل الخدمات"], ["/account/wallet", "▣", "محفظتي"],
  ["/account/wallet", "＋", "إضافة رصيد"], ["/account/orders", "🛒", "طلباتي"],
  ["/account/notifications", "♧", "الإشعارات"], ["/account/security", "⬡", "الحماية"],
  ["/account/developer", "⌘", "ربط API"], ["/account/support", "✉", "الدعم الفني"],
];
const publicLinks = [["/", "⌂", "الرئيسية"], ["/products", "▦", "كل الخدمات"], ["/login", "↪", "تسجيل الدخول"], ["/register", "＋", "إنشاء حساب"]];

export function StorefrontSidebar({ viewer, storeName, logoUrl }: { viewer: { name: string; balance: number } | null; storeName: string; logoUrl: string | null }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const links = viewer ? mainLinks : publicLinks;
  const active = (href: string) => href === "/" ? path === "/" : path === href || path.startsWith(href + "/");
  return <>
    <button className="side-mobile-toggle" onClick={() => setOpen(v => !v)} aria-label="فتح القائمة">☰</button>
    {open && <button className="side-scrim" onClick={() => setOpen(false)} aria-label="إغلاق القائمة" />}
    <aside className={`store-sidebar ${open ? "is-open" : ""}`} dir="rtl">
      <Link href="/" className="side-brand" onClick={() => setOpen(false)}>
        {logoUrl ? <Image src={logoUrl} alt="" width={42} height={42} unoptimized /> : <span className="side-brand-mark">T</span>}
        <span><b>{storeName}</b><small>متجرك الرقمي الموثوق</small></span>
      </Link>
      <div className="side-user">
        <div className="side-avatar">{viewer?.name?.trim()?.[0] || "ز"}</div>
        <div className="side-user-copy"><b>{viewer?.name || "زائر المتجر"}</b><small>{viewer ? "حساب عميل" : "أهلاً بك في TAIM STORE"}</small></div>
        {viewer && <span className="side-tier">★</span>}
        {viewer && <strong className="side-balance">{new Intl.NumberFormat("ar", {maximumFractionDigits:2}).format(viewer.balance)} ر.س</strong>}
      </div>
      <div className="side-lang"><button type="button" aria-label="العربية">🇸🇦 <small>العربية</small></button><button type="button" aria-label="English">🇬🇧 <small>English</small></button></div>
      <div className="side-label">القائمة الرئيسية</div>
      <nav className="side-nav">
        {links.map(([href, icon, label]) => <Link key={`${href}-${label}`} href={href} onClick={() => setOpen(false)} aria-current={active(href) ? "page" : undefined} className={active(href) ? "active" : ""}><span className="side-nav-icon">{icon}</span><span>{label}</span>{label === "إضافة رصيد" && <em>جديد</em>}</Link>)}
      </nav>
      <div className="side-label side-more-label">معلومات المتجر</div>
      <nav className="side-nav side-secondary">
        <Link href="/products"><span className="side-nav-icon">♧</span><span>وكلاؤنا وخدماتنا</span></Link>
        <Link href="/account/support"><span className="side-nav-icon">ⓘ</span><span>من نحن / تواصل معنا</span></Link>
      </nav>
      <div className="side-bottom"><span className="online-dot"/> جميع الحقوق محفوظة © {new Date().getFullYear()}<b>TAIM STORE</b></div>
    </aside>
  </>;
}
