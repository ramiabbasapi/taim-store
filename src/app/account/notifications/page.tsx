import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { getT } from "@/lib/i18n-server";
import { Icon } from "@/components/icons";
import { PageHead } from "@/components/shop/PageHead";
import { fmtDateTime } from "@/components/shop/format";
import { markRead } from "./actions";

export const dynamic = "force-dynamic";

export default async function Notifications() {
  const { sb } = await requireUser();
  const { t } = await getT();
  const { data, error } = await sb.from("notifications").select("id,kind,title_ar,body_ar,link,read_at,created_at").order("created_at", { ascending: false }).limit(60);
  return (
    <div>
      <PageHead title={t("الإشعارات")} icon="bell" back="/" />
      {error ? <div className="empty-state"><b>{t("تعذّر تحميل الإشعارات")}</b></div> :
        !data?.length ? <div className="empty-state"><Icon name="clipboard" size={92} /><b>{t("لا توجد إشعارات")}</b></div> :
        <div className="tx-list">
          {data.map((n) => (
            <div key={n.id} className={`tx-row${n.read_at ? "" : " unread"}`}>
              <div style={{ minWidth: 0, flex: 1 }}>
                <b>{n.title_ar}</b><p>{n.body_ar}</p><p>{fmtDateTime(n.created_at)}</p>
                {n.link && (n.link.startsWith("/") && !n.link.startsWith("//")) && <Link href={n.link} style={{ color: "var(--acc)", fontSize: 13, fontWeight: 700 }}>{t("فتح")}</Link>}
              </div>
              {!n.read_at && <form action={markRead}><input type="hidden" name="id" value={n.id} /><button className="btn-ghost">{t("تحديد كمقروء")}</button></form>}
            </div>
          ))}
        </div>}
    </div>
  );
}
