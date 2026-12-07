import { requireUser } from "@/lib/auth";
import { Card, Empty, Notice } from "@/components/ui";

export const dynamic = "force-dynamic";
const ST: Record<string, string> = {
  pending: "بانتظار المعالجة", awaiting_payment: "بانتظار الدفع", paid: "مدفوع", processing: "قيد التنفيذ", queued: "في الطابور",
  sending: "جارٍ الإرسال", completed: "مكتمل", done: "مكتمل", failed: "فشل", cancelled: "ملغى", rejected: "مرفوض", refunded: "مُسترد",
};

export default async function Orders({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  const { sb } = await requireUser();
  const sp = await searchParams;
  const { data, error } = await sb.from("orders").select("id,order_no,product_name,target,qty,price,status,created_at,currency_code,currency_amount,exchange_rate_snapshot,vip_level_snapshot,vip_discount_percent").order("id", { ascending: false }).limit(50);
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">طلباتي</h1>
      {sp.new && <Notice kind="ok">تم إنشاء طلبك بنجاح.</Notice>}
      {error ? <Empty title="تعذّر تحميل الطلبات" /> : !data?.length ? <Empty title="لا طلبات بعد" hint="ابدأ من صفحة المنتجات" /> :
        data.map((o) => (
          <Card key={o.id} className="flex flex-wrap items-center justify-between gap-2">
            <div><b>{o.product_name}</b><p className="text-sm text-muted" dir="ltr">{o.order_no} · {o.target}</p></div>
            <div className="text-end"><b>{Number(o.price).toFixed(3)} USD</b>{o.currency_code === "SYP" && <p className="text-xs text-muted">{Number(o.currency_amount ?? 0).toLocaleString("en-US")} ل.س · صرف {Number(o.exchange_rate_snapshot).toLocaleString("en-US")}</p>}<p className="text-xs text-muted">VIP {o.vip_level_snapshot} · خصم {Number(o.vip_discount_percent ?? 0)}%</p><p className="text-sm text-acc">{ST[o.status] ?? o.status}</p></div>
          </Card>
        ))}
    </div>
  );
}
