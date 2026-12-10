import { notFound } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { PageHead } from "@/components/shop/PageHead";
import { DeliveredCodes } from "@/components/shop/DeliveredCodes";
import { fmtDateTime, fmtCurrency } from "@/components/shop/format";
import { getSypRate } from "@/lib/shop";

export const dynamic = "force-dynamic";

export default async function OrderDetails({ params }: { params: Promise<{ id: string }> }) {
  const parsed = z.coerce.number().int().positive().safeParse((await params).id);
  if (!parsed.success) notFound();

  const { sb, user } = await requireUser();
  const [{ data: profile }, rate] = await Promise.all([
    sb.from("profiles").select("preferred_currency").eq("id", user.id).single(),
    getSypRate(),
  ]);
  const currency = profile?.preferred_currency === "SYP" ? "SYP" : "USD";
  const { data: order, error } = await sb
    .from("orders")
    .select("id,order_no,user_id,product_name,target,recipient,qty,price,status,created_at,currency_code,currency_amount,exchange_rate_snapshot,vip_level_snapshot,vip_discount_percent,delivery_type")
    .eq("id", parsed.data)
    .eq("user_id", user.id)
    .maybeSingle();
  if (error || !order) notFound();

  const { data: codes } = order.delivery_type === "stock_codes"
    ? await sb.from("digital_codes").select("code_value").eq("order_id", order.id).eq("status", "sold").order("id")
    : { data: [] };

  return (
    <div>
      <PageHead title={`طلب ${order.order_no || `#${order.id}`}`} icon="clipboard" back="/account/orders" />
      <div className="panel">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="sub">رقم الطلب الداخلي #{order.id}</p>
            <h2>{order.product_name}</h2>
          </div>
          <span className="st">{order.status}</span>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 mt-5">
          <div className="tx-row"><div><small>السعر</small><b>{fmtCurrency(Number(order.price), currency, rate)}</b></div></div>
          <div className="tx-row"><div><small>الكمية</small><b>{order.qty}</b></div></div>
          <div className="tx-row"><div><small>الحالة</small><b>{order.status}</b></div></div>
          <div className="tx-row"><div><small>التاريخ</small><b>{fmtDateTime(order.created_at)}</b></div></div>
        </div>
        {order.target && (
          <div className="mg-info mt-4"><b>بيانات التنفيذ</b><span dir="ltr">{order.target}</span></div>
        )}
        {order.recipient && typeof order.recipient === "object" && Object.keys(order.recipient).length > 0 && (
          <div className="mg-info mt-4">
            <b>حقول الشراء المحفوظة</b>
            {Object.entries(order.recipient).map(([key, value]) => (
              <div key={key} dir="ltr" style={{ display:"flex", justifyContent:"space-between", gap:12 }}>
                <span>{key}</span><b>{String(value)}</b>
              </div>
            ))}
          </div>
        )}
        {!!codes?.length && <DeliveredCodes codes={codes.map((code) => code.code_value)} />}
      </div>
    </div>
  );
}
