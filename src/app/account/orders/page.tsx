import { requireUser } from "@/lib/auth";
import { Icon } from "@/components/icons";
import { PageHead } from "@/components/shop/PageHead";
import { fmtDateTime, fmtUsd } from "@/components/shop/format";

export const dynamic = "force-dynamic";
const ST: Record<string, string> = {
  pending: "بانتظار المعالجة", awaiting_payment: "بانتظار الدفع", paid: "مدفوع", processing: "قيد التنفيذ", queued: "في الطابور",
  sending: "جارٍ الإرسال", completed: "مكتمل", done: "مكتمل", failed: "فشل", cancelled: "ملغى", rejected: "مرفوض", refunded: "مُسترد",
};
const tone = (s: string) => (["completed", "done", "paid"].includes(s) ? "ok" : ["failed", "cancelled", "rejected"].includes(s) ? "err" : ["refunded", "pending", "awaiting_payment"].includes(s) ? "warn" : "");

export default async function Orders({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  const { sb } = await requireUser();
  const sp = await searchParams;
  const { data, error } = await sb.from("orders").select("id,order_no,product_name,target,qty,price,status,created_at,currency_code,currency_amount,exchange_rate_snapshot,vip_level_snapshot,vip_discount_percent").order("id", { ascending: false }).limit(50);
  return (
    <div>
      <PageHead title="طلباتي" icon="cart" back="/" />
      {sp.new && <p role="status" className="mg-msg ok" style={{ color: "var(--ink)", marginBottom: 14 }}>تم إنشاء طلبك بنجاح.</p>}
      {error ? <div className="empty-state"><b>تعذّر تحميل الطلبات</b></div> : !data?.length ? <div className="empty-state"><Icon name="clipboard" size={92} /><b>لا توجد عناصر</b><span>ابدأ من صفحة الخدمات</span></div> :
        <div className="tx-list">
          {data.map((o) => (
            <div className="tx-row" key={o.id}>
              <div><b>{o.product_name}</b><p dir="ltr" style={{ textAlign: "start" }}>{o.order_no} · {o.target}</p><p>{fmtDateTime(o.created_at)} · الكمية {o.qty}</p></div>
              <div className="tx-amt" style={{ color: "var(--ink)" }}>{fmtUsd(Number(o.price))}
                <small>{o.currency_code === "SYP" ? `${Number(o.currency_amount ?? 0).toLocaleString("en-US")} ل.س · صرف ${Number(o.exchange_rate_snapshot).toLocaleString("en-US")}` : ""}</small>
                <small>VIP {o.vip_level_snapshot} · خصم {Number(o.vip_discount_percent ?? 0)}%</small>
                <span className={`st ${tone(o.status)}`}>{ST[o.status] ?? o.status}</span></div>
            </div>
          ))}
        </div>}
    </div>
  );
}
