import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import { getViewer } from "@/lib/viewer";

const ITEMS = [
  ["/admin/dashboard", "لوحة المعلومات", "▦", "reports.view"],
  ["/admin/products", "المنتجات", "▣", "products.manage"],
  ["/admin/stock-codes", "مخزون الأكواد", "⌑", "products.manage"],
  ["/admin/categories", "الأقسام", "◫", "products.manage"],
  ["/admin/providers", "مزودو API", "⌘", "providers.manage"],
  ["/admin/mapping", "ربط المنتجات بالمزودين", "⇄", "products.manage"],
  ["/admin/payment-methods", "طرق الإيداع", "◉", "payments.review"],
  ["/admin/orders", "الطلبات", "▤", "orders.manage"],
  ["/admin/deposits", "الإيداعات", "＋", "payments.review"],
  ["/admin/withdrawals", "السحوبات", "↗", "payments.review"],
  ["/admin/users", "المستخدمون", "♙", "users.view"],
  ["/admin/pricing", "العملات والأسعار", "＄", "prices.manage"],
  ["/admin/banners", "البنرات والمحتوى", "▧", "cms.manage"],
  ["/admin/settings", "إعدادات المتجر", "⚙", "settings.manage"],
  ["/admin/vip", "مستويات VIP", "◇", "users.vip.manage"],
  ["/admin/support", "الدعم الفني", "✉", "support.view"],
  ["/admin/roles", "الأدوار والصلاحيات", "♧", "roles.manage"],
  ["/admin/logs", "سجل العمليات", "≡", "logs.view"],
] as const;

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const viewer = await getViewer();
  const sb = await supabaseServer();
  const checks = await Promise.all(ITEMS.map((item) => sb.rpc("has_permission", { p: item[3] })));
  const canManageProducts = ITEMS.some((item, index) => item[3] === "products.manage" && checks[index].data === true);
  const canManageProviders = ITEMS.some((item, index) => item[3] === "providers.manage" && checks[index].data === true);
  const links = ITEMS.filter((item, index) => checks[index].data === true && (item[0] !== "/admin/mapping" || (canManageProducts && canManageProviders)));
  const groups = [
    { title: "العمليات", paths: ["/admin/dashboard", "/admin/orders", "/admin/deposits", "/admin/withdrawals", "/admin/support"] },
    { title: "الكتالوج", paths: ["/admin/products", "/admin/stock-codes", "/admin/categories", "/admin/providers", "/admin/mapping", "/admin/payment-methods", "/admin/pricing", "/admin/banners"] },
    { title: "الحسابات والإعدادات", paths: ["/admin/users", "/admin/vip", "/admin/roles", "/admin/settings", "/admin/logs"] },
  ];
  return <div className="admin-shell" dir="rtl">
    <aside className="admin-sidebar">
      <Link href="/admin/dashboard" className="admin-brand"><span className="admin-brand-mark">T</span><span><b>TAIM STORE</b><small>لوحة الإدارة</small></span></Link>
      <div className="admin-side-label">القائمة الرئيسية</div>
      <nav className="admin-nav" aria-label="قائمة الإدارة">
        {groups.map((group) => {
          const groupLinks = links.filter(([href]) => group.paths.includes(href));
          if (!groupLinks.length) return null;
          return <div className="admin-nav-group" key={group.title}>
            <span className="admin-nav-label">{group.title}</span>
            {groupLinks.map(([href, label, icon]) => <Link key={href} href={href} className="admin-nav-link"><span aria-hidden="true">{icon}</span>{label}</Link>)}
          </div>;
        })}
      </nav>
      <div className="admin-sidebar-bottom"><span className="admin-online-dot"/> <span>جلسة آمنة · {viewer?.name || "مدير النظام"}</span><Link href="/" className="admin-store-link">العودة إلى المتجر ←</Link></div>
    </aside>
    <section className="admin-workspace">
      <div className="admin-topbar"><div><span className="admin-breadcrumb">TAIM STORE / CONTROL CENTER</span><b>مركز إدارة المتجر</b></div><Link href="/" className="admin-top-link">عرض المتجر ↗</Link></div>
      <div className="admin-content">{children}</div>
    </section>
  </div>;
}
