import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { getT } from "@/lib/i18n-server";
import { Icon } from "@/components/icons";
import { PageHead } from "@/components/shop/PageHead";
import { fmtDateTime, fmtCurrency } from "@/components/shop/format";
import { getSypRate } from "@/lib/shop";

export const dynamic = "force-dynamic";
const STATUS: Record<string, [string, string]> = { pending: ["قيد المراجعة", "warn"], approved: ["مقبول", "ok"], rejected: ["مرفوض", "err"] };

type Top = { id: number; method_name: string; amount: number | string; credit: number | string; currency_code: string | null; status: string; note: string | null; created_at: string; payment_url: string | null };

/** دفعاتي: طلبات الإيداع التي أرسلها العميل وحالة كل منها. */
export default async function Payments({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const sp = await searchParams;
  const { t } = await getT();
  const { sb, user } = await requireUser();
  const [{ data: profile }, rate] = await Promise.all([
    sb.from("profiles").select("preferred_currency").eq("id", user.id).single(),
    getSypRate(),
  ]);
  const currency = profile?.preferred_currency === "SYP" ? "SYP" : "USD";
  const { data, error } = await sb.from("topups").select("id,method_name,amount,credit,currency_code,status,note,created_at,payment_url").order("id", { ascending: false }).limit(100);
  const all = (data ?? []) as Top[];
  const status = sp.status && sp.status in STATUS ? sp.status : null;
  const rows = status ? all.filter((x) => x.status === status) : all;
  const n = (s: string) => all.filter((x) => x.status === s).length;
  return (
    <div>
      <PageHead title={t("دفعاتي")} icon="card" back="/account/wallet" />
      <div className="chip-row">
        <Link href="/account/payments" className="chip" aria-current={!status}>{t("الكل")} <span className="count">{all.length}</span></Link>
        {Object.entries(STATUS).map(([k, [label]]) => <Link key={k} href={`/account/payments?status=${k}`} className="chip" aria-current={status === k}>{t(label)} <span className="count">{n(k)}</span></Link>)}
        <Link href="/account/wallet/deposit" className="btn-solid" style={{ marginInlineStart: "auto" }}><Icon name="plus" size={18} />{t("إيداع جديد")}</Link>
      </div>
      {error ? <div className="empty-state"><b>{t("تعذّر تحميل الدفعات")}</b></div> :
        !rows.length ? <div className="empty-state"><Icon name="clipboard" size={92} /><b>{t("لا توجد عناصر")}</b></div> :
        <div className="tx-list">
          {rows.map((d) => {
            const [label, cls] = STATUS[d.status] ?? [d.status, ""];
            return (
              <div className="tx-row" key={d.id}>
                <div><b>#{d.id} · {d.method_name}</b><p>{fmtDateTime(d.created_at)}</p>{d.note && <p>{d.note}</p>}
                  {d.payment_url && d.status === "pending" && <a href={d.payment_url} target="_blank" rel="noopener noreferrer" style={{ color: "var(--acc)", fontSize: 13, fontWeight: 700 }}>{t("متابعة الدفع")} ↗</a>}</div>
                <div className="tx-amt pos" style={{ color: "var(--ink)" }}>{Number(d.amount).toLocaleString("en-US")} {d.currency_code ?? ""}<small>{t("رصيد متوقع")}: {fmtCurrency(Number(d.credit), currency, rate, t("ل.س"))}</small><span className={`st ${cls}`}>{t(label)}</span></div>
              </div>
            );
          })}
        </div>}
    </div>
  );
}
