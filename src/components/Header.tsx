import Link from "next/link";
import Image from "next/image";
import { BrandMark } from "@/components/BrandMark";
import { SidebarToggle } from "@/components/SidebarToggle";
import { Icon } from "@/components/icons";
import { getViewer } from "@/lib/viewer";
import { getSettings, safeUrl } from "@/lib/settings";
import { getT } from "@/lib/i18n-server";
import { getSypRate } from "@/lib/shop";
import { fmtCurrency } from "@/components/shop/format";

export async function Header() {
  const [viewer, settings, { t }, rate] = await Promise.all([getViewer(), getSettings(), getT(), getSypRate()]);
  const logoUrl = safeUrl(settings.logo_url);
  return (
    <header className="topbar">
      {viewer && <SidebarToggle />}
      {viewer ? <>
        <Link href="/account/avatar" className="tb-btn" aria-label="تغيير الصورة الشخصية" title="الصورة الشخصية" style={{padding:3}}>
          <span style={{width:30,height:30,borderRadius:"50%",overflow:"hidden",display:"grid",placeItems:"center",background:"linear-gradient(135deg,var(--accent),#7c3aed)",color:"#fff",fontWeight:800,fontSize:13}}>
            {viewer.avatarUrl ? <Image src={viewer.avatarUrl} alt="" width={30} height={30} unoptimized style={{width:30,height:30,objectFit:"cover"}} /> : (viewer.name.trim()[0]?.toUpperCase() || "T")}
          </span>
        </Link>
        {viewer.name && <Link href="/account/security" className="tb-btn" style={{gap:6,fontSize:12,fontWeight:700}} aria-label="إعدادات الحساب">
          <span>{viewer.name}</span>
          {viewer.identityVerified && <span title="حساب موثّق" aria-label="حساب موثّق" style={{display:"inline-grid",placeItems:"center",width:17,height:17,borderRadius:"50%",background:"#2563eb",color:"#fff",fontSize:11,lineHeight:1}}>✓</span>}
        </Link>}
        <Link href="/account/wallet" className="tb-wallet" aria-label={t("محفظتي")}><span className="tb-plus"><Icon name="plus" size={16} /></span><span dir="ltr">{fmtCurrency(viewer.balance, viewer.currency, rate)}</span></Link>
        {viewer.isAdmin && <Link href="/admin/dashboard" className="tb-btn tb-admin" aria-label={t("لوحة تحكم الإدارة")} title={t("لوحة تحكم الإدارة")}><Icon name="shield" /><span>{t("الإدارة")}</span></Link>}
        <Link href="/account/notifications" className="tb-btn" aria-label={t("الإشعارات")}><Icon name="bell" />{viewer.unread > 0 && <span className="tb-dot">{viewer.unread > 9 ? "9+" : viewer.unread}</span>}</Link>
      </> : <Link href="/login" className="tb-btn" aria-label={t("تسجيل الدخول")}><Icon name="user" /></Link>}
      <Link href="/" className="tb-brand" aria-label={settings.store_name || "TAIM STORE"}>
        {logoUrl ? <Image src={logoUrl} alt="" width={30} height={30} unoptimized className="h-[30px] w-[30px] rounded-lg object-contain" /> : <BrandMark size={32} />}
        <span>{settings.store_name_en || "TAIM STORE"}</span>
      </Link>
    </header>
  );
}
