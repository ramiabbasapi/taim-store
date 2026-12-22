import Link from "next/link";
import { BrandMark } from "@/components/BrandMark";
import { supabaseServer } from "@/lib/supabase/server";
import { getViewer } from "@/lib/viewer";
import { AdminNavigation } from "@/components/AdminNavigation";
import { getT } from "@/lib/i18n-server";
import { Icon } from "@/components/icons";

const ITEMS = [
  ["/admin/dashboard", "لوحة المعلومات", "▦", "reports.view"],
  ["/admin/orders", "الطلبات", "▤", "orders.manage"],
  ["/admin/deposits", "الإيداعات", "＋", "finance.manage"],
  ["/admin/withdrawals", "السحوبات", "↗", "finance.manage"],
  ["/admin/support", "الدعم الفني", "✉", "support.manage"],
  ["/admin/notifications", "الإشعارات", "♧", "notifications.manage"],
  ["/admin/products", "المنتجات", "▣", "catalog.manage"],
  ["/admin/provider-catalog", "كتالوج خدمات المزودين", "▤", "products.manage"],
  ["/admin/stock-codes", "مخزون الأكواد", "⌑", "catalog.manage"],
  ["/admin/categories", "الأقسام", "◫", "catalog.manage"],
  ["/admin/providers", "مزودو API", "⌘", "providers.manage"],
  ["/admin/aswad", "مصدر الكتالوج و ASWAD", "◍", "providers.manage"],
  ["/admin/mapping", "ربط المنتجات بالمزودين", "⇄", "catalog.manage"],
  ["/admin/payment-methods", "طرق الإيداع", "◉", "finance.manage"],
  ["/admin/deposit-eligibility", "أهلية وسائل الإيداع", "◉", "finance.manage"],
  ["/admin/users", "المستخدمون", "♙", "users.manage"],
  ["/admin/identity-verifications", "توثيق الهوية", "✓", "users.manage"],
  ["/admin/pricing", "العملات والأسعار", "＄", "prices.manage"],
  ["/admin/banners", "البنرات والمحتوى", "▧", "content.manage"],
  ["/admin/settings", "إعدادات المتجر", "⚙", "settings.manage"],
  ["/admin/media", "مكتبة الصور", "▧", "settings.manage"],
  ["/admin/vip", "مستويات VIP", "◇", "users.manage"],
  ["/admin/roles", "الأدوار والصلاحيات", "♧", "admin.access"],
  ["/admin/logs", "سجل العمليات", "≡", "admin.access"],
] as const;

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const [viewer, { t, lang }] = await Promise.all([getViewer(), getT()]);
  const sb = await supabaseServer();
  const checks = viewer?.isAdmin ? ITEMS.map(() => ({ data: true })) : await Promise.all(ITEMS.map((item) => sb.rpc("has_permission", { p_code: item[3] })));
  const canManageProducts = ITEMS.some((item, index) => item[3] === "catalog.manage" && checks[index].data === true);
  const canManageProviders = ITEMS.some((item, index) => item[3] === "providers.manage" && checks[index].data === true);
  const links = ITEMS.filter((item, index) => checks[index].data === true && (item[0] !== "/admin/mapping" || (canManageProducts && canManageProviders)));
  const groups = [
    { title: t("العمليات"), paths: ["/admin/dashboard", "/admin/orders", "/admin/deposits", "/admin/withdrawals", "/admin/support", "/admin/notifications"] },
    { title: t("الكتالوج"), paths: ["/admin/products", "/admin/provider-catalog", "/admin/stock-codes", "/admin/categories", "/admin/providers", "/admin/aswad", "/admin/mapping", "/admin/payment-methods", "/admin/deposit-eligibility", "/admin/pricing", "/admin/banners"] },
    { title: t("الحسابات والإعدادات"), paths: ["/admin/users", "/admin/identity-verifications", "/admin/vip", "/admin/roles", "/admin/settings", "/admin/media", "/admin/logs"] },
  ];
  const navGroups = groups.map((group) => ({title:group.title,items:links.filter(([href])=>group.paths.includes(href)).map(([href,label,icon])=>({href,label:t(label),icon}))})).filter((group)=>group.items.length>0);
  return <div className="admin-shell" dir={lang === "en" ? "ltr" : "rtl"}>
    <aside className="admin-sidebar">
      <Link href="/admin/dashboard" className="admin-brand"><BrandMark size={42} /><span><b>TAIM STORE</b><small>{t("لوحة الإدارة")}</small></span></Link>
      <div className="admin-side-label">{t("القائمة الرئيسية")}</div><AdminNavigation groups={navGroups} />
      <div className="admin-sidebar-bottom"><span className="admin-online-dot"/> <span>{t("جلسة آمنة")} · {viewer?.name || t("مدير النظام")}</span><Link href="/" className="admin-store-link">{t("العودة إلى المتجر")} ←</Link></div>
    </aside>
    <section className="admin-workspace"><div className="admin-topbar"><div><span className="admin-breadcrumb">TAIM STORE / CONTROL CENTER</span><b>{t("مركز إدارة المتجر")}</b></div><div className="flex items-center gap-3"><Link href="/account/notifications" className="admin-top-link relative" aria-label={t("الإشعارات")}><Icon name="bell" size={18}/>{(viewer?.unread ?? 0) > 0 && <span className="absolute -end-2 -top-2 rounded-full bg-red-500 px-1.5 py-0.5 text-[10px] font-bold text-white">{viewer!.unread > 9 ? "9+" : viewer!.unread}</span>}</Link><Link href="/" className="admin-top-link">{t("عرض المتجر")} ↗</Link></div></div><div className="admin-content">{children}</div></section>
  </div>;
}
