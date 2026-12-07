import { requireUser } from "@/lib/auth";
import { Card, Empty } from "@/components/ui";

export const dynamic = "force-dynamic";
const KIND: Record<string, string> = { order: "طلب", topup: "شحن رصيد", refund: "استرجاع", withdrawal: "سحب", adjust: "تعديل إداري" };

export default async function Wallet() {
  const { sb, user } = await requireUser();
  const [{ data: p }, { data: rows, error }] = await Promise.all([
    sb.from("profiles").select("balance").eq("id", user.id).single(),
    sb.from("ledger").select("id,kind,amount,note,created_at").order("id", { ascending: false }).limit(50),
  ]);
  return (
    <div className="space-y-4">
      <Card><p className="text-muted">رصيدك</p><p className="text-3xl font-bold text-acc">{Number(p?.balance ?? 0).toFixed(2)} $</p></Card>
      <h2 className="text-xl font-bold">سجل العمليات</h2>
      {error ? <Empty title="تعذّر تحميل السجل" /> : !rows?.length ? <Empty title="لا عمليات بعد" /> :
        rows.map((r) => (
          <Card key={r.id} className="flex justify-between">
            <div><b>{KIND[r.kind] ?? r.kind}</b><p className="text-sm text-muted">{r.note}</p></div>
            <b dir="ltr" className={Number(r.amount) < 0 ? "text-err" : "text-ok"}>{Number(r.amount)}</b>
          </Card>
        ))}
    </div>
  );
}
