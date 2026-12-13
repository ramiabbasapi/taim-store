import { requirePermission } from "@/lib/auth";
import { Card, Empty } from "@/components/ui";
import { reviewOrder, refundOrder, sendOrderMessage } from "./actions";
import OrderRecipientFields from "./OrderRecipientFields";

export const dynamic = "force-dynamic";
const allowed = ["processing","queued","manual_review","completed","rejected","failed","refunded","cancelled"];
const labels: Record<string,string> = { processing:"قيد التنفيذ",queued:"قيد التنفيذ",completed:"مقبول",done:"مقبول",rejected:"مرفوض",failed:"مرفوض",pending_confirmation:"بانتظار التأكيد",manual_review:"بحاجة لمراجعة",refunded:"مسترد",cancelled:"ملغي" };

export default async function AdminOrders({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { sb } = await requirePermission("orders.view");
  const { status = "" } = await searchParams;
  let query = sb.from("orders").select("id,order_no,user_id,product_id,product_name,target,recipient,qty,price,currency_code,final_amount_usd,status,provider_ref,delivery_type,fulfillment,provider_id,customer_message,note,created_at").order("created_at",{ascending:false}).limit(100);
  if (allowed.includes(status)) query=query.eq("status",status);
  const {data,error}=await query;
  const productIds=[...new Set((data??[]).map(o=>o.product_id).filter((id):id is number=>Number.isSafeInteger(id)))];
  const {data:fieldProducts}=productIds.length?await sb.from("products").select("id,required_fields,optional_fields,response_mode,success_message_ar,failure_message_ar").in("id",productIds):{data:[]};
  const productsById=new Map((fieldProducts??[]).map(p=>[p.id,p]));
  const fieldsByProduct=new Map((fieldProducts??[]).map(p=>[p.id,[...(Array.isArray(p.required_fields)?p.required_fields:[]),...(Array.isArray(p.optional_fields)?p.optional_fields:[])] as Record<string,unknown>[]]));
  return <main className="space-y-4 py-6" dir="rtl">
    <header><p className="text-sm text-acc">TAIM STORE / ADMIN</p><h1 className="text-3xl font-bold">الطلبات</h1><p className="mt-1 text-sm text-muted">راجع بيانات العميل، حدّد النتيجة، وأرسل له رسالة واضحة. طلبات API تُحسم بنتيجة المزود.</p></header>
    <form className="flex gap-2"><select name="status" defaultValue={status} className="field flex-1"><option value="">كل الحالات</option>{allowed.map(v=><option key={v} value={v}>{labels[v]||v}</option>)}</select><button className="rounded-xl bg-acc px-4 font-bold text-white">تصفية</button></form>
    {error?<Empty title="تعذر تحميل الطلبات" hint={error.message}/>:!data?.length?<Empty title="لا توجد طلبات"/>:<section className="space-y-3">
      {data.map(order=>{
        const product=productsById.get(order.product_id);
        const isApi=order.fulfillment==="api"||order.delivery_type==="api";
        const canReview=!["completed","done","rejected","failed","refunded","cancelled"].includes(order.status);
        const canRefund=["failed","rejected"].includes(order.status);
        return <Card key={order.id}>
          <div className="flex flex-wrap justify-between gap-2"><div><b>{order.order_no||`#${order.id}`} · {order.product_name}</b>
            {order.target&&order.target!=="manual_request"&&<p className="text-xs text-muted">{order.target}</p>}
            <p className="text-xs text-muted">الكمية {order.qty} · {isApi?"تنفيذ آلي عبر API":order.delivery_type==="stock_codes"?"تسليم من المخزون":"تنفيذ يدوي"}</p><p className="text-xs text-muted" dir="ltr">{order.user_id}</p></div>
            <div className="text-start"><b dir="ltr">${Number(order.final_amount_usd??order.price).toFixed(3)}</b><p className="text-xs text-muted">{labels[order.status]||order.status}</p></div></div>
          {order.recipient&&typeof order.recipient==="object"&&Object.keys(order.recipient as Record<string,unknown>).length>0&&<OrderRecipientFields fields={order.recipient as Record<string,unknown>} definitions={fieldsByProduct.get(order.product_id)??[]} adminOnly/>}
          {order.customer_message&&<div className="mt-3 rounded-xl border border-line bg-black/5 p-3 text-sm"><b>آخر رسالة للعميل</b><p className="mt-1 whitespace-pre-wrap">{order.customer_message}</p></div>}
          <p className="mt-2 text-xs text-muted">{new Date(order.created_at).toLocaleString("ar")}{order.provider_ref?` · Provider Ref: ${order.provider_ref}`:""}</p>
          {canReview&&!isApi&&<form action={reviewOrder} className="mt-3 grid gap-2 border-t border-line pt-3">
            <input type="hidden" name="id" value={order.id}/>
            <label className="text-sm">نتيجة الطلب<select name="status" defaultValue="processing" className="field mt-1"><option value="processing">قيد التنفيذ</option><option value="completed">مقبول / تم التنفيذ</option><option value="rejected">مرفوض</option></select></label>
            <label className="text-sm">رسالة العميل<textarea name="message" rows={2} maxLength={2000} placeholder={product?.response_mode==="automatic"?"اتركها فارغة لاستخدام الرسالة التلقائية للمنتج، أو اكتب رسالة خاصة لهذا الطلب.":"اكتب الرسالة التي ستصل للعميل عند القبول أو الرفض."} className="field mt-1"/></label>
            <label className="text-sm">ملاحظة داخلية اختيارية<input name="note" maxLength={1000} placeholder="ملاحظة للإدارة فقط" className="field mt-1"/></label>
            <button className="rounded-xl bg-acc px-4 py-2 text-sm font-bold text-white">حفظ النتيجة وإرسال الرسالة</button>
            {product?.response_mode==="automatic"&&<p className="text-xs text-muted">الرسائل التلقائية: نجاح «{product.success_message_ar}» · رفض «{product.failure_message_ar}».</p>}
          </form>}
          {isApi&&<p className="mt-3 rounded-lg bg-blue-500/10 p-3 text-xs text-muted">نتيجة هذا الطلب تأتي من المزود تلقائياً؛ يمكنك إرسال توضيح يدوي للعميل بعد ظهور النتيجة.</p>}
          {["completed","done","rejected","failed"].includes(order.status)&&<form action={sendOrderMessage} className="mt-3 grid gap-2 border-t border-line pt-3"><input type="hidden" name="id" value={order.id}/><label className="text-sm">إرسال رسالة إضافية أو يدوية للعميل<textarea name="message" rows={2} required minLength={2} maxLength={2000} className="field mt-1" placeholder="اكتب الرسالة التي تريد إرسالها"/></label><button className="rounded-xl border border-line px-4 py-2 text-sm font-bold">إرسال الرسالة</button></form>}
          {canRefund&&<form action={refundOrder} className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3"><input type="hidden" name="id" value={order.id}/><input name="note" maxLength={500} placeholder="سبب الاسترداد" className="field min-w-0 flex-1"/><button className="rounded-xl bg-red-600 px-4 py-2 text-sm font-bold text-white">استرداد المبلغ</button></form>}
        </Card>;
      })}
    </section>}
  </main>;
}
