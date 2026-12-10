import Link from "next/link";
import Image from "next/image";
import { SidebarToggle } from "@/components/SidebarToggle";
import { Icon } from "@/components/icons";
import { getViewer } from "@/lib/viewer";
import { getSettings, safeUrl } from "@/lib/settings";
import { getT } from "@/lib/i18n-server";
import { getSypRate } from "@/lib/shop";

/** الشريط العلوي: زر القائمة + الرصيد (مع زر + للإيداع) + الإشعارات، واسم المتجر صغيراً في الطرف الآخر. */
export async function Header() {
  const [viewer, settings, { t }, rate] = await Promise.all([getViewer(), getSettings(), getT(), getSypRate()]);
  const logoUrl = safeUrl(settings.logo_url);
  return (
    <header className="topbar">
      <SidebarToggle />
      {viewer ? <>
        <Link href="/account/wallet" className="tb-wallet" aria-label={t("محفظتي")}>
          <span className="tb-plus"><Icon name="plus" size={16} /></span>
          <span dir="ltr">{viewer.currency === "SYP" && rate > 0 ? `${new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(viewer.balance * rate)} ل.س` : `${new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(viewer.balance)}`}</span>
        </Link>
        {viewer.isAdmin && <Link href="/admin/dashboard" className="tb-btn tb-admin" aria-label={t("لوحة تحكم الإدارة")} title={t("لوحة تحكم الإدارة")}><Icon name="shield" /><span>{t("الإدارة")}</span></Link>}
        <Link href="/account/notifications" className="tb-btn" aria-label={t("الإشعارات")}>
          <Icon name="bell" />{viewer.unread > 0 && <span className="tb-dot">{viewer.unread > 9 ? "9+" : viewer.unread}</span>}
        </Link>
      </> : (
        <Link href="/login" className="tb-btn" aria-label={t("تسجيل الدخول")}><Icon name="user" /></Link>
      )}
      <Link href="/" className="tb-brand" aria-label={settings.store_name || "TAIM STORE"}>
        {logoUrl ? <Image src={logoUrl} alt="" width={30} height={30} unoptimized className="h-[30px] w-[30px] rounded-lg object-contain" /> : <span className="tb-brand-mark">T</span>}
        <span>{settings.store_name_en || "TAIM STORE"}</span>
      </Link>
    </header>
  );
}
