import Link from "next/link";
import { signOut } from "@/app/(auth)/actions";
import { BrandMark } from "@/components/auth/BrandMark";
import { ThemeToggle } from "@/components/ThemeToggle";
import { getViewer } from "@/lib/viewer";
import { getSettings } from "@/lib/settings";
import { supabaseServer } from "@/lib/supabase/server";

const money = (n: number) => new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(n);

function Search({ className = "" }: { className?: string }) {
  return (
    <form action="/products" role="search" className={`relative ${className}`}>
      <input name="q" type="search" placeholder="ابحث عن لعبة أو خدمة…" aria-label="بحث"
        className="h-11 w-full rounded-full border-[1.5px] border-line bg-panel pe-4 ps-11 text-[15px] text-ink placeholder:text-muted focus:border-acc focus:outline-none" />
      <button className="absolute start-1.5 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full" aria-label="بحث">🔍</button>
    </form>
  );
}

export async function Header({ theme }: { theme: "dark" | "light" }) {
  const [v, s] = await Promise.all([getViewer(), getSettings()]);
  let canManageProviders = false;
  let canManagePrices = false;
  let canReviewPayments = false;
  let canManageSupport = false;
  let canManageVip = false;
  let canViewUsers = false;
  let canManageProducts = false;
  let canManageCms = false;
  let canViewReports = false;
  let canManageRoles = false;
  let canManageSettings = false;
  let canViewLogs = false;
  if (v) {
    const sb = await supabaseServer();
    const [{ data: providerPermission }, { data: pricePermission }, { data: paymentPermission }, { data: supportPermission }, { data: vipPermission }, { data: usersPermission }, { data: productsPermission }, { data: cmsPermission }, { data: reportsPermission }, { data: rolesPermission }, { data: settingsPermission }, { data: logsPermission }] = await Promise.all([
      sb.rpc("has_permission", { p: "providers.manage" }),
      sb.rpc("has_permission", { p: "prices.manage" }),
      sb.rpc("has_permission", { p: "payments.review" }),
      sb.rpc("has_permission", { p: "support.view" }),
      sb.rpc("has_permission", { p: "users.vip.manage" }),
      sb.rpc("has_permission", { p: "users.view" }),
      sb.rpc("has_permission", { p: "products.manage" }),
      sb.rpc("has_permission", { p: "cms.manage" }),
      sb.rpc("has_permission", { p: "reports.view" }),
      sb.rpc("has_permission", { p: "roles.manage" }),
      sb.rpc("has_permission", { p: "settings.manage" }),
      sb.rpc("has_permission", { p: "logs.view" }),
    ]);
    canManageProviders = providerPermission === true;
    canManagePrices = pricePermission === true;
    canReviewPayments = paymentPermission === true;
    canManageSupport = supportPermission === true;
    canManageVip = vipPermission === true;
    canViewUsers = usersPermission === true;
    canManageProducts = productsPermission === true;
    canManageCms = cmsPermission === true;
    canViewReports = reportsPermission === true;
    canManageRoles = rolesPermission === true;
    canManageSettings = settingsPermission === true;
    canViewLogs = logsPermission === true;
  }
  const name = s.store_name || s.store_name_en || "TAIM STORE";
  return (
    <header className="glass sticky top-0 z-40 border-b-[1.5px] border-line">
      <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
        <Link href="/" className="flex items-center gap-2.5 text-lg font-bold" dir="ltr">
          <BrandMark size={34} /><span className="hidden sm:inline">{name}</span>
        </Link>
        <nav className="ms-3 hidden items-center gap-1 text-[15px] font-medium text-muted md:flex">
          <Link href="/" className="rounded-lg px-3 py-1.5 hover:bg-panel hover:text-ink">الرئيسية</Link>
          <Link href="/products" className="rounded-lg px-3 py-1.5 hover:bg-panel hover:text-ink">المنتجات</Link>
          {v && <Link href="/account/orders" className="rounded-lg px-3 py-1.5 hover:bg-panel hover:text-ink">طلباتي</Link>}
          {v && <Link href="/account/support" className="rounded-lg px-3 py-1.5 hover:bg-panel hover:text-ink">الدعم الفني</Link>}
          {v && <Link href="/account/notifications" className="rounded-lg px-3 py-1.5 hover:bg-panel hover:text-ink">الإشعارات</Link>}
          {v && <Link href="/account/security" className="rounded-lg px-3 py-1.5 hover:bg-panel hover:text-ink">أمان الحساب</Link>}
          {v && <Link href="/account/developer" className="rounded-lg px-3 py-1.5 hover:bg-panel hover:text-ink">تكامل API</Link>}
          {canManageProviders && <Link href="/admin/providers" className="rounded-lg px-3 py-1.5 hover:bg-panel hover:text-ink">إدارة المزودين</Link>}
          {canManageProviders && <Link href="/admin/mapping" className="rounded-lg px-3 py-1.5 hover:bg-panel hover:text-ink">ربط المنتجات</Link>}
          {canManagePrices && <Link href="/admin/pricing" className="rounded-lg px-3 py-1.5 hover:bg-panel hover:text-ink">العملات وVIP</Link>}
          {canReviewPayments && <Link href="/admin/deposits" className="rounded-lg px-3 py-1.5 hover:bg-panel hover:text-ink">مراجعة الإيداعات</Link>}
          {canManageSupport && <Link href="/admin/support" className="rounded-lg px-3 py-1.5 hover:bg-panel hover:text-ink">تذاكر الدعم</Link>}
          {canManageVip && <Link href="/admin/vip" className="rounded-lg px-3 py-1.5 hover:bg-panel hover:text-ink">إدارة VIP</Link>}
          {canViewReports && <Link href="/admin/dashboard" className="rounded-lg px-3 py-1.5 hover:bg-panel hover:text-ink">لوحة الإدارة</Link>}
          {canViewUsers && <Link href="/admin/users" className="rounded-lg px-3 py-1.5 hover:bg-panel hover:text-ink">المستخدمون</Link>}
          {canManageProducts && <Link href="/admin/products" className="rounded-lg px-3 py-1.5 hover:bg-panel hover:text-ink">المنتجات</Link>}
          {canManageProducts && <Link href="/admin/categories" className="rounded-lg px-3 py-1.5 hover:bg-panel hover:text-ink">الأقسام</Link>}
          {canManageCms && <Link href="/admin/banners" className="rounded-lg px-3 py-1.5 hover:bg-panel hover:text-ink">البنرات</Link>}
          {canReviewPayments && <Link href="/admin/withdrawals" className="rounded-lg px-3 py-1.5 hover:bg-panel hover:text-ink">السحوبات</Link>}
          {canManageRoles && <Link href="/admin/roles" className="rounded-lg px-3 py-1.5 hover:bg-panel hover:text-ink">الأدوار</Link>}
          {canManageSettings && <Link href="/admin/settings" className="rounded-lg px-3 py-1.5 hover:bg-panel hover:text-ink">الإعدادات</Link>}
          {canViewLogs && <Link href="/admin/logs" className="rounded-lg px-3 py-1.5 hover:bg-panel hover:text-ink">السجلات</Link>}
        </nav>
        <Search className="mx-2 hidden flex-1 md:block md:max-w-md" />
        <div className="ms-auto flex items-center gap-2 md:ms-0">
          <ThemeToggle initial={theme} />
          {v ? (
            <>
              <Link href="/account/wallet" className="flex h-[42px] items-center gap-2 rounded-xl border-[1.5px] border-line bg-panel px-3 text-sm font-bold text-acc hover:border-acc">
                <span aria-hidden="true">👛</span><span dir="ltr">${money(v.balance)}</span>
              </Link>
              <form action={signOut}><button className="icon-btn" aria-label="تسجيل الخروج" title="تسجيل الخروج"><span aria-hidden="true">🚪</span></button></form>
            </>
          ) : (
            <>
              <Link href="/login" className="hidden h-[42px] items-center rounded-xl px-3 text-[15px] font-semibold hover:text-acc sm:flex">دخول</Link>
              <Link href="/register" className="flex h-[42px] items-center rounded-xl bg-gradient-to-br from-acc2 to-acc px-4 text-[15px] font-bold text-white">حساب جديد</Link>
            </>
          )}
        </div>
      </div>
      <div className="mx-auto max-w-6xl px-4 pb-3 md:hidden"><Search /></div>
    </header>
  );
}
