import { requirePermission } from "@/lib/auth";
import { Card, Empty } from "@/components/ui";
import { completeManualOrder, refundOrder } from "./actions";
import OrderRecipientFields from "./OrderRecipientFields";

export const dynamic = "force-dynamic";

const allowed = ["pending", "awaiting_payment", "paid", "processing", "completed", "failed", "cancelled", "refunded", "queued", "sending", "done", "rejected"];

export default async function AdminOrders({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { sb } = await requirePermission("orders.view");
  const { status = "" } = await searchParams;
  let query = sb.from("orders")
    .select("id,order_no,user_id,product_id,product_name,target,recipient,qty,price,currency_code,final_amount_usd,status,provider_ref,delivery_type,provider_id,created_at")
    .order("created_at", { ascending: false }).limit(100);
  if (allowed.includes(status)) query = query.eq("status", status);
  const { data, error } = await query;
  const productIds = [...new Set((data ?? []).map((order) => order.product_id).filter((id): id is number => Number.isSafeInteger(id)))];
  const { data: fieldProducts } = productIds.length
    ? await sb.from("products").select("id,required_fields,optional_fields").in("id", productIds)
    : { data: [] };
  const fieldsByProduct = new Map((fieldProducts ?? []).map((product) => [product.id, [...(Array.isArray(product.required_fields) ? product.required_fields : []), ...(Array.isArray(product.optional_fields) ? product.optional_fields : [])] as Record<string, unknown>[]]));

  return (
    <main className="space-y-4 py-6" dir="rtl">
      <header>
        <p className="text-sm text-acc">TAIM STORE / ADMIN</p>
        <h1 className="text-3xl font-bold">الطلبات</h1>
        <p className="mt-1 text-sm text-muted">آخر 100 طلب. أكد التنفيذ اليدوي بعد إتمامه فعلياً؛ الاسترداد ينفذ عبر معاملة مالية محمية.</p>
      </header>
      <form className="flex gap-2">
        <select name="status" defaultValue={status} className="field flex-1">
          <option value="">كل الحالات</option>
          {allowed.map((value) => <option key={value} value={value}>{value}</option>)}
        </select>
        <button className="rounded-xl bg-acc px-4 font-bold text-white">تصفية</button>
      </form>

      {error ? <Empty title="تعذر تحميل الطلبات" hint={error.message} /> :
        !data?.length ? <Empty title="لا توجد طلبات" /> :
          <section className="space-y-3">
            {data.map((order) => {
              const canCompleteManual = ["queued", "processing"].includes(order.status) &&
                ["manual", "staff"].includes(order.delivery_type || "manual") && !order.provider_id;
              const canRefund = ["failed", "rejected"].includes(order.status);
              return (
                <Card key={order.id}>
                  <div className="flex flex-wrap justify-between gap-2">
                    <div>
                      <b>{order.order_no || `#${order.id}`} · {order.product_name}</b>
                      {order.target && order.target !== "manual_request" && <p className="text-xs text-muted">{order.target}</p>}
                      <p className="text-xs text-muted">الكمية {order.qty}</p>
                      <p className="text-xs text-muted" dir="ltr">{order.user_id}</p>
                    </div>
                    <div className="text-start">
                      <b dir="ltr">${Number(order.final_amount_usd ?? order.price).toFixed(3)}</b>
                      <p className="text-xs text-muted">{order.status}</p>
                    </div>
                  </div>
                  {order.recipient && typeof order.recipient === "object" && Object.keys(order.recipient as Record<string, unknown>).length > 0 && <OrderRecipientFields fields={order.recipient as Record<string, unknown>} definitions={fieldsByProduct.get(order.product_id) ?? []} adminOnly />}
                  <p className="mt-2 text-xs text-muted">
                    {new Date(order.created_at).toLocaleString("ar")}
                    {order.provider_ref ? ` · Provider Ref: ${order.provider_ref}` : ""}
                  </p>
                  {canCompleteManual && <form action={completeManualOrder} className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3">
                    <input type="hidden" name="id" value={order.id} />
                    <input name="note" required minLength={8} maxLength={1000} placeholder="ملاحظة توثّق التنفيذ الفعلي" className="field min-w-0 flex-1" />
                    <button className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white">تأكيد التنفيذ اليدوي</button>
                  </form>}
                  {canRefund && <form action={refundOrder} className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3">
                    <input type="hidden" name="id" value={order.id} />
                    <input name="note" maxLength={500} placeholder="سبب الاسترداد" className="field min-w-0 flex-1" />
                    <button className="rounded-xl bg-red-600 px-4 py-2 text-sm font-bold text-white">استرداد المبلغ</button>
                  </form>}
                </Card>
              );
            })}
          </section>}
    </main>
  );
}
