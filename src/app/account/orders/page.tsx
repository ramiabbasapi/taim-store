import { requireUser } from "@/lib/auth";
import { getT } from "@/lib/i18n-server";
import { Icon } from "@/components/icons";
import { PageHead } from "@/components/shop/PageHead";
import { fmtDateTime, fmtCurrency } from "@/components/shop/format";
import { getSypRate } from "@/lib/shop";
import { DeliveredCodes } from "@/components/shop/DeliveredCodes";
import Link from "next/link";

export const dynamic = "force-dynamic";
const ST: Record<string, string> = {
  pending: "بانتظار المعالجة", awaiting_payment: "بانتظار الدفع", paid: "مدفوع", processing: "قيد التنفيذ", queued: "في الطابور",
  sending: "جارٍ الإرسال", completed: "مكتمل", done: "مكتمل", failed: "فشل", cancelled: "ملغى", rejected: "مرفوض", refunded: "مُسترد",
};
const tone = (s: string) => (["completed", "done", "paid"].includes(s) ? "ok" : ["failed", "cancelled", "rejected"].includes(s) ? "err" : ["refunded", "pending", "awaiting_payment"].includes(s) ? "warn" : "");

export default async function Orders({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  const { sb, user } = await requireUser();
  const { t } = await getT();
  const [{ data: profile }, rate] = await Promise.all([
    sb.from("profiles").select("preferred_currency").eq("id", user.id).single(),
    getSypRate(),
  ]);
  const currency = profile?.preferred_currency === "SYP" ? "SYP" : "USD";
  const sp = await searchParams;
  const { data: orderData, error } = await sb.from("orders").select("id,order_no,product_name,target,recipient,qty,price,status,created_at,currency_code,currency_amount,exchange_rate_snapshot,vip_level_snapshot,vip_discount_percent,delivery_type").order("id", { ascending: false }).limit(50);
  const orderIds = (orderData ?? []).map((order) => order.id);
  const { data: codeData, error: codeError } = orderIds.length
    ? await sb.from("digital_codes").select("order_id,code_value").in("order_id", orderIds).eq("status", "sold").order("id")
    : { data: [], error: null };
  const codesByOrder = new Map<number, string[]>();
  for (const row of codeData ?? []) {
    if (row.order_id === null) continue;
    const codes = codesByOrder.get(row.order_id) ?? [];
    codes.push(row.code_value);
    codesByOrder.set(row.order_id, codes);
  }
  const data = orderData;
  return (
    <div>
      <PageHead title={t("طلباتي")} icon="cart" back="/" />
      {sp.new && <p role="status" className="mg-msg ok" style={{ color: "var(--ink)", marginBottom: 14 }}>{t("تم إنشاء طلبك بنجاح.")}</p>}
      {error ? <div className="empty-state"><b>{t("تعذّر تحميل الطلبات")}</b></div> : !data?.length ? <div className="empty-state"><Icon name="clipboard" size={92} /><b>{t("لا توجد عناصر")}</b><span>{t("ابدأ من صفحة الخدمات")}</span></div> :
        <div className="tx-list">
          {data.map((o) => (
            <Link className="tx-row" key={o.id} href={`/account/orders/${o.id}`}>
              <div className="min-w-0 flex-1"><b>{o.product_name}</b><p dir="ltr" style={{ textAlign: "start" }}>{o.order_no} · {o.delivery_type === "stock_codes" ? "أكواد رقمية" : o.target}</p><p>{fmtDateTime(o.created_at)} · {t("الكمية")} {o.qty}</p>
                {codesByOrder.has(o.id) && <DeliveredCodes codes={codesByOrder.get(o.id) ?? []} />}
                {o.delivery_type === "stock_codes" && codeError && <p role="alert" className="mt-2 text-xs text-red-500">تعذر تحميل الأكواد المسلّمة. أعد المحاولة لاحقاً أو تواصل مع الدعم.</p>}
              </div>
              <div className="tx-amt" style={{ color: "var(--ink)" }}>{fmtCurrency(Number(o.price), currency, rate, t("ل.س"))}
                <small>{o.currency_code === "SYP" ? `${Number(o.currency_amount ?? 0).toLocaleString("en-US")} {t("ل.س")} · {t("صرف")} ${Number(o.exchange_rate_snapshot).toLocaleString("en-US")}` : ""}</small>
                <small>VIP {o.vip_level_snapshot} · {t("خصم")} {Number(o.vip_discount_percent ?? 0)}%</small>
                <span className={`st ${tone(o.status)}`}>{t(ST[o.status] ?? o.status)}</span></div>
            </Link>
          ))}
        </div>}
    </div>
  );
}
