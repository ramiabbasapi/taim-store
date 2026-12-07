import { requireUser } from "@/lib/auth";
import { Card, Empty } from "@/components/ui";
import { DepositForm } from "./DepositForm";

export const dynamic = "force-dynamic";
const KIND: Record<string, string> = { order: "شراء", topup: "إيداع", refund: "استرداد", withdrawal: "سحب", adjust: "تعديل إداري" };
const STATUS: Record<string, string> = { pending: "قيد المراجعة", approved: "مقبول", rejected: "مرفوض" };

export default async function Wallet() {
  const { sb, user } = await requireUser();
  const [{ data: p }, { data: rows, error }, { data: methods }, { data: deposits }] = await Promise.all([
    sb.from("profiles").select("balance,vip_level,is_wholesale").eq("id", user.id).single(),
    sb.from("ledger").select("id,kind,amount,note,created_at,balance_after").order("id", { ascending: false }).limit(50),
    sb.from("topup_methods").select("id,name,currency,min_amount,max_amount,account_info,instructions_ar,payment_mode").eq("active", true).order("sort"),
    sb.from("topups").select("id,method_name,amount,credit,currency_code,exchange_rate_snapshot,status,note,created_at").order("id", { ascending: false }).limit(20),
  ]);
  return <div className="space-y-5 py-4">
    <Card><p className="text-muted">رصيد المحفظة بالدولار</p><p className="text-3xl font-bold text-acc" dir="ltr">{Number(p?.balance ?? 0).toFixed(3)} USD</p><p className="mt-2 text-xs text-muted">مستوى VIP {p?.vip_level ?? 1}{p?.is_wholesale ? " · تاجر جملة" : ""}</p></Card>
    <DepositForm methods={methods ?? []} />
    <section className="space-y-3"><h2 className="text-xl font-bold">طلبات الإيداع</h2>
      {!deposits?.length ? <Empty title="لا توجد طلبات إيداع" /> : deposits.map((d: any) => <Card key={d.id} className="flex flex-wrap justify-between gap-2">
        <div><b>#{d.id} · {d.method_name}</b><p className="text-sm text-muted">{new Date(d.created_at).toLocaleString("ar")}</p>{d.note && <p className="text-xs text-muted">{d.note}</p>}</div>
        <div className="text-end"><b>{Number(d.amount).toLocaleString("en-US")} {d.currency_code}</b><p className="text-sm text-muted">رصيد متوقع: {Number(d.credit).toFixed(3)} USD</p><p className={`text-sm ${d.status === "approved" ? "text-emerald-500" : d.status === "rejected" ? "text-red-500" : "text-acc"}`}>{STATUS[d.status] ?? d.status}</p></div>
      </Card>)}</section>
    <section className="space-y-3"><h2 className="text-xl font-bold">سجل حركات المحفظة</h2>
      {error ? <Empty title="تعذّر تحميل السجل" /> : !rows?.length ? <Empty title="لا عمليات بعد" /> : rows.map((r: any) => <Card key={r.id} className="flex justify-between gap-2">
        <div><b>{KIND[r.kind] ?? r.kind}</b><p className="text-sm text-muted">{r.note}</p></div>
        <div className="text-end"><b dir="ltr" className={Number(r.amount) < 0 ? "text-red-500" : "text-emerald-500"}>{Number(r.amount) > 0 ? "+" : ""}{Number(r.amount).toFixed(3)} USD</b>{r.balance_after != null && <p className="text-xs text-muted">الرصيد بعد الحركة: {Number(r.balance_after).toFixed(3)}</p>}</div>
      </Card>)}</section>
  </div>;
}
