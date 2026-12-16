import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { getT } from "@/lib/i18n-server";
import { Icon } from "@/components/icons";
import { PageHead } from "@/components/shop/PageHead";
import { fmtDateTime } from "@/components/shop/format";
import { markRead, markAllRead } from "./actions";

export const dynamic = "force-dynamic";

export default async function Notifications() {
  const { sb, user } = await requireUser();
  const { t, lang } = await getT();
  const { data, error } = await sb.from("notifications")
    .select("id,kind,title_ar,title_en,body_ar,body_en,link,read_at,created_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false }).limit(100);
  const unread = data?.filter((n) => !n.read_at).length ?? 0;
  return (
    <div>
      <PageHead title={t("الإشعارات")} icon="bell" back="/" />
      {unread > 0 && <form action={markAllRead} className="mb-3 flex justify-end">
        <button className="btn-ghost">{lang === "en" ? "Mark all as read" : "تحديد الكل كمقروء"}</button>
      </form>}
      {error ? <div className="empty-state"><b>{t("تعذّر تحميل الإشعارات")}</b></div> :
        !data?.length ? <div className="empty-state"><Icon name="clipboard" size={92} /><b>{t("لا توجد إشعارات")}</b></div> :
        <div className="tx-list">
          {data.map((n) => (
            <div key={n.id} className={`tx-row${n.read_at ? "" : " unread"}`}>
              <div style={{ minWidth: 0, flex: 1 }}>
                <b>{lang === "en" ? (n.title_en || n.title_ar) : n.title_ar}</b>
                <p>{lang === "en" ? (n.body_en || n.body_ar) : n.body_ar}</p>
                <p>{fmtDateTime(n.created_at)}</p>
                {n.link && n.link.startsWith("/") && !n.link.startsWith("//") &&
                  <Link href={n.link} style={{ color: "var(--acc)", fontSize: 13, fontWeight: 700 }}>{t("فتح")}</Link>}
              </div>
              {!n.read_at && <form action={markRead}><input type="hidden" name="id" value={n.id} /><button className="btn-ghost">{t("تحديد كمقروء")}</button></form>}
            </div>
          ))}
        </div>}
    </div>
  );
}
