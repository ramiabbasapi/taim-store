import Link from "next/link";
import { SidebarToggle } from "@/components/SidebarToggle";
import { Icon } from "@/components/icons";
import { getViewer } from "@/lib/viewer";
import { getSettings } from "@/lib/settings";

/** الشريط العلوي: زر القائمة + الرصيد (مع زر + للإيداع) + الإشعارات، واسم المتجر صغيراً في الطرف الآخر. */
export async function Header() {
  const [viewer, settings] = await Promise.all([getViewer(), getSettings()]);
  return (
    <header className="topbar" dir="rtl">
      <SidebarToggle />
      {viewer ? <>
        <Link href="/account/wallet" className="tb-wallet" aria-label="محفظتي">
          <span className="tb-plus"><Icon name="plus" size={16} /></span>
          <span dir="ltr">${new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(viewer.balance)}</span>
        </Link>
        <Link href="/account/notifications" className="tb-btn" aria-label="الإشعارات">
          <Icon name="bell" />{viewer.unread > 0 && <span className="tb-dot">{viewer.unread > 9 ? "9+" : viewer.unread}</span>}
        </Link>
      </> : (
        <Link href="/login" className="tb-btn" aria-label="تسجيل الدخول"><Icon name="user" /></Link>
      )}
      <span className="tb-brand">{settings.store_name_en || settings.store_name || "TAIM STORE"}</span>
    </header>
  );
}
