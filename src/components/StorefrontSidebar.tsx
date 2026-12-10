"use client";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useSearchParams } from "next/navigation";
import { Icon, type IconName } from "@/components/icons";
import { InstallApp } from "@/components/InstallApp";
import { useLang, useT } from "@/components/I18n";
import { ThemeToggle } from "@/components/ThemeToggle";
import { closeSidebarOnMobile } from "@/components/sidebar-state";

type Viewer = { name: string; balance: number; vip: number; isAdmin: boolean } | null;
type Item = { href: string; icon: IconName; color: string; label: string; badge?: string };
type Category = { id: number; title: string; emoji: string | null };

const memberItems: Item[] = [
  { href: "/", icon: "home", color: "#9333EA", label: "الرئيسية" },
  { href: "/products", icon: "grid", color: "#2563EB", label: "التصنيفات" },
  { href: "/products?all=1", icon: "grid", color: "#9333EA", label: "جميع المنتجات" },
  { href: "/about#agents", icon: "globe", color: "#2563EB", label: "وكلاؤنا" },
  { href: "/account/wallet", icon: "wallet", color: "#9333EA", label: "محفظتي" },
  { href: "/account/wallet/deposit", icon: "addcard", color: "#2563EB", label: "شحن الرصيد", badge: "جديد" },
  { href: "/account/payments", icon: "card", color: "#7C3AED", label: "سجل المعاملات" },
  { href: "/account/favorites", icon: "heart", color: "#2563EB", label: "المفضلة" },
  { href: "/account/orders", icon: "clipboard", color: "#9333EA", label: "طلباتي" },
  { href: "/account/notifications", icon: "bell", color: "#2563EB", label: "الإشعارات" },
  { href: "/account/security", icon: "shield", color: "#7C3AED", label: "حسابي" },
  { href: "/account/support", icon: "headset", color: "#2563EB", label: "الدعم والتواصل" },
];
const guestItems: Item[] = [
  { href: "/", icon: "home", color: "#34d399", label: "الرئيسية" },
  { href: "/products", icon: "grid", color: "#60a5fa", label: "التصنيفات" },
  { href: "/products?all=1", icon: "grid", color: "#9333EA", label: "جميع المنتجات" },
];
const infoItems: Item[] = [
  { href: "/about", icon: "info", color: "#38bdf8", label: "من نحن" },
  { href: "/terms", icon: "doc", color: "#cbd5e1", label: "سياسة الاستخدام" },
];

export function StorefrontSidebar(props: {
  viewer: Viewer; storeName: string; logoUrl: string | null; rate: number; theme: "dark" | "light";
  whatsapp: string | null; telegram: string | null;
  googleAction: () => Promise<void>; signOutAction: () => Promise<void>; langAction: (f: FormData) => Promise<void>;
  categories?: Category[];
}) {
  const t = useT();
  const lang = useLang();
  const { viewer, storeName, logoUrl, rate, theme, whatsapp, telegram } = props;
  const path = usePathname();
  const search = useSearchParams();
  const active = (href: string) => {
    if (href === "/") return path === "/";
    if (href === "/products") return path === "/products" && !search.get("all") && !search.get("cat");
    if (href === "/products?all=1") return path === "/products" && search.get("all") === "1";
    if (href === "/account/wallet") return path === href || (path.startsWith(href + "/") && !path.startsWith("/account/wallet/deposit"));
    return path === href || path.startsWith(href + "/");
  };
  const link = (i: Item) => (
    <Link key={i.href} href={i.href} onClick={closeSidebarOnMobile} className={active(i.href) ? "active" : ""} aria-current={active(i.href) ? "page" : undefined}>
      <Icon name={i.icon} color={i.color} size={21} /><span>{t(i.label)}</span>{i.badge && <em className="side-badge" style={{ fontStyle: "normal" }}>{t(i.badge)}</em>}
    </Link>
  );
  const usd = new Intl.NumberFormat("en-US", { maximumFractionDigits: 3 }).format(viewer?.balance ?? 0);
  const syp = viewer && rate > 0 ? new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(viewer.balance * rate) : null;

  return <>
    <button type="button" className="side-scrim" onClick={closeSidebarOnMobile} aria-label={t("إغلاق القائمة")} />
    <aside className="sidebar" aria-label={t("القائمة الرئيسية")}>
      <Link href="/" className="side-brand" onClick={closeSidebarOnMobile}>
        {logoUrl ? <Image src={logoUrl} alt="" width={42} height={42} unoptimized /> : <span className="side-mark">T</span>}
        <span><b>{storeName}</b><small>{t("متجرك الرقمي الموثوق")}</small></span>
      </Link>

      {viewer ? <>
        <div className="side-user">
          <div className="side-avatar">{viewer.name.trim()[0]?.toUpperCase() || "T"}</div>
          <b>{viewer.name || t("عميل TAIM")}</b>
          <span className="side-tier">VIP {viewer.vip} ★</span>
          <span className="side-balance" dir="ltr">${usd}</span>
          {syp && <span className="side-balance-sub" dir="ltr">≈ {syp} {t("ل.س")}</span>}
        </div>
        <div className="side-actions">
          <Link href="/account/notifications" className="round-btn" aria-label={t("الإشعارات")} onClick={closeSidebarOnMobile}><Icon name="bell" size={18} /></Link>
          <Link href="/account/security" className="round-btn" aria-label={t("حسابي")} onClick={closeSidebarOnMobile}><Icon name="user" size={18} /></Link>
          <form action={props.signOutAction}><button className="round-btn" aria-label={t("تسجيل الخروج")} title={t("تسجيل الخروج")}><Icon name="logout" size={18} /></button></form>
        </div>
      </> : (
        <div className="side-login">
          <h3>{t("تسجيل الدخول")}</h3>
          <p>{t("قم بتسجيل الدخول وتمتع بتجربة شراء سهلة")}</p>
          <Link href="/login" className="btn-pill solid" onClick={closeSidebarOnMobile}><Icon name="login" size={17} />{t("تسجيل الدخول")}</Link>
          <form action={props.googleAction}><button className="btn-pill light"><b style={{ fontSize: 16 }}>G</b>{t("تسجيل بواسطة غوغل")}</button></form>
          <Link href="/register" className="btn-pill" style={{ marginTop: 9, color: "inherit", border: "1px solid rgba(255,255,255,.25)" }} onClick={closeSidebarOnMobile}>{t("إنشاء حساب جديد")}</Link>
        </div>
      )}

      <nav className="side-nav">{(viewer ? memberItems : guestItems).map(link)}</nav>
      {viewer?.isAdmin && <nav className="side-nav side-admin-nav"><Link href="/admin/dashboard" onClick={closeSidebarOnMobile} className={path.startsWith("/admin") ? "active" : ""}><Icon name="shield" color="#38bdf8" size={21} /><span>لوحة تحكم الإدارة</span><em className="side-badge">ADMIN</em></Link></nav>}
      {!!props.categories?.length && (
        <>
          <div className="side-sep" />
          <div className="side-category-nav" aria-label={t("الأقسام")}>
            <span className="side-category-title">{t("الأقسام")}</span>
            {props.categories.slice(0, 8).map((category) => (
              <Link key={category.id} href={`/products?cat=${category.id}`} onClick={closeSidebarOnMobile}>
                <span aria-hidden="true">{category.emoji || "◆"}</span>
                <span>{category.title}</span>
              </Link>
            ))}
          </div>
        </>
      )}
      {(viewer || telegram) && (
        <nav className="side-nav">
          {telegram
            ? <a href={telegram} target="_blank" rel="noopener noreferrer" onClick={closeSidebarOnMobile}><Icon name="telegram" color="#2563EB" size={21} /><span>{t("التلجرام")}</span></a>
            : <Link href="/account/support" onClick={closeSidebarOnMobile}><Icon name="telegram" color="#2563EB" size={21} /><span>{t("التلجرام")}</span></Link>}
        </nav>
      )}
      <div className="side-sep" />
      <nav className="side-nav">{infoItems.map(link)}</nav>
      <div className="side-sep" />
      <nav className="side-nav"><InstallApp /></nav>
      <ThemeToggle initial={theme} />
      <form action={props.langAction} className="side-lang" aria-label={t("اللغة")}>
        <button name="lang" value="ar" aria-pressed={lang === "ar"}>العربية</button>
        <button name="lang" value="en" aria-pressed={lang === "en"}>English</button>
      </form>
      {(whatsapp || telegram) && (
        <div className="side-social">
          {whatsapp && <a className="round-btn" href={whatsapp} target="_blank" rel="noopener noreferrer" aria-label={t("واتساب")}><Icon name="whatsapp" size={18} /></a>}
          {telegram && <a className="round-btn" href={telegram} target="_blank" rel="noopener noreferrer" aria-label={t("تيليجرام")}><Icon name="telegram" size={18} /></a>}
        </div>
      )}
      <div className="side-copy">{storeName} © {new Date().getFullYear()}</div>
    </aside>
  </>;
}
