import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { getT } from "@/lib/i18n-server";
import { Icon } from "@/components/icons";
import { PageHead } from "@/components/shop/PageHead";
import { fmtDateTime } from "@/components/shop/format";
import { TICKET_STATUS } from "@/components/shop/ticket-status";
import { createTicket } from "./actions";

export const dynamic = "force-dynamic";

export default async function SupportHome() {
  const { sb } = await requireUser();
  const { t } = await getT();
  const { data, error } = await sb.from("support_tickets").select("id,ticket_no,subject,category,status,priority,created_at,last_message_at").order("created_at", { ascending: false }).limit(50);
  return (
    <div>
      <PageHead title={t("الدعم الفني")} icon="headset" back="/" />
      <div className="panel">
        <h2>{t("فتح تذكرة جديدة")}</h2><p className="sub">{t("اشرح مشكلتك وسيردّ عليك فريق الدعم هنا.")}</p>
        <form action={createTicket} className="stack">
          <label>{t("عنوان المشكلة")}<input name="subject" required minLength={3} maxLength={200} className="field" /></label>
          <label>{t("التصنيف")}<select name="category" className="field"><option value="general">{t("عام")}</option><option value="order">{t("طلب")}</option><option value="payment">{t("دفع")}</option><option value="wallet">{t("المحفظة")}</option><option value="account">{t("الحساب")}</option><option value="technical">{t("مشكلة تقنية")}</option></select></label>
          <label>{t("رقم الطلب (اختياري)")}<input name="order_id" type="number" min="1" className="field" /></label>
          <label>{t("شرح المشكلة")}<textarea name="body" required minLength={1} maxLength={5000} rows={4} className="field" /></label>
          <button className="btn-solid">{t("إرسال التذكرة")}</button>
        </form>
      </div>
      <h2 style={{ margin: "22px 0 10px", fontSize: 20, fontWeight: 800 }}>{t("تذاكري السابقة")}</h2>
      {error ? <div className="empty-state"><b>{t("تعذّر تحميل التذاكر")}</b><span>{t("تحقق من تطبيق Migration 009")}</span></div> :
        !data?.length ? <div className="empty-state"><Icon name="clipboard" size={92} /><b>{t("لا توجد تذاكر حالياً")}</b></div> :
        <div className="tx-list">
          {data.map((tk) => {
            const [label, cls] = TICKET_STATUS[tk.status] ?? [tk.status, ""];
            return <Link key={tk.id} href={`/account/support/${tk.id}`} className="tx-row"><div><b>{tk.ticket_no || `#${tk.id}`} · {tk.subject}</b><p>{fmtDateTime(tk.created_at)}</p></div><span className={`st ${cls}`}>{t(label)}</span></Link>;
          })}
        </div>}
    </div>
  );
}
