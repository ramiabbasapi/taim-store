import { notFound } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { PageHead } from "@/components/shop/PageHead";
import { DeliveredCodes } from "@/components/shop/DeliveredCodes";
import OrderRecipientFields from "@/app/admin/orders/OrderRecipientFields";
import { fmtDateTime, fmtStoredCurrency } from "@/components/shop/format";

export const dynamic = "force-dynamic";
const STATUS_LABEL: Record<string,string> = {processing:"قيد التنفيذ",queued:"قيد التنفيذ",completed:"مقبول",done:"مقبول",rejected:"مرفوض",failed:"مرفوض",refunded:"مسترد",cancelled:"ملغي",pending_confirmation:"بانتظار التأكيد",manual_review:"قيد المراجعة"};

export default async function OrderDetails({ params }: { params: Promise<{ id: string }> }) {
  const parsed = z.coerce.number().int().positive().safeParse((await params).id);
  if (!parsed.success) notFound();

  const { sb, user } = await requireUser();
  const { data: order, error } = await sb
    .from("orders")
    .select("id,order_no,user_id,product_id,product_name,target,recipient,qty,price,status,created_at,currency_code,currency_amount,exchange_rate_snapshot,vip_level_snapshot,vip_discount_percent,delivery_type,customer_message")
    .eq("id", parsed.data)
    .eq("user_id", user.id)
    .maybeSingle();
  if (error || !order) notFound();
  const { data: fieldProduct } = await sb.from("products").select("required_fields,optional_fields").eq("id", order.product_id).maybeSingle();
  const fieldDefinitions = [...(Array.isArray(fieldProduct?.required_fields) ? fieldProduct.required_fields : []), ...(Array.isArray(fieldProduct?.optional_fields) ? fieldProduct.optional_fields : [])] as Record<string, unknown>[];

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
          <span className="st">{STATUS_LABEL[order.status]||order.status}</span>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 mt-5">
          <div className="tx-row"><div><small>السعر</small><b>{fmtStoredCurrency(Number(order.currency_amount ?? order.price), order.currency_code)}</b></div></div>
          <div className="tx-row"><div><small>الكمية</small><b>{order.qty}</b></div></div>
          <div className="tx-row"><div><small>الحالة</small><b>{STATUS_LABEL[order.status]||order.status}</b></div></div>
          <div className="tx-row"><div><small>التاريخ</small><b>{fmtDateTime(order.created_at)}</b></div></div>
        </div>
        {order.customer_message && <div className="mg-info mt-4"><b>رسالة المتجر</b><span className="whitespace-pre-wrap">{order.customer_message}</span></div>}
        {order.target && order.target !== "manual_request" && (
          <div className="mg-info mt-4"><b>بيانات التنفيذ</b><span dir="ltr">{order.target}</span></div>
        )}
        {order.recipient && typeof order.recipient === "object" && Object.keys(order.recipient).length > 0 && <OrderRecipientFields fields={order.recipient as Record<string, unknown>} definitions={fieldDefinitions} heading="البيانات التي أرسلتها" />}
        {!!codes?.length && <DeliveredCodes codes={codes.map((code) => code.code_value)} />}
      </div>
    </div>
  );
}
