import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { getSypRate } from "@/lib/shop";
import { getT } from "@/lib/i18n-server";
import { KINDS, KIND_LABEL, parseRange } from "@/lib/wallet-range";
import { Icon } from "@/components/icons";
import { PageHead } from "@/components/shop/PageHead";
import { fmtDateTime, fmtSyp, fmtUsd } from "@/components/shop/format";

export const dynamic = "force-dynamic";
const SHOW = 200;

type Row = { id: number; kind: string; amount: number | string; note: string | null; created_at: string; balance_after: number | string | null };
type DepositRow = {id:number;method_name:string;amount:number|string;credit:number|string;currency_code:string;exchange_rate_snapshot:number|string;status:string;created_at:string;txn:string};

export default async function Wallet({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; kind?: string }> }) {
  const sp = await searchParams;
  const { t } = await getT();
  const { sb, user } = await requireUser();
  const r = parseRange(sp);
  const [{ data: p }, { data, error }, { data: pending }, {data: depositRows}, rate] = await Promise.all([
    sb.from("profiles").select("balance,preferred_currency").eq("id", user.id).single(),
    sb.from("ledger").select("id,kind,amount,note,created_at,balance_after").gte("created_at", r.gte).lt("created_at", r.lt).order("id", { ascending: false }).limit(2000),
    sb.from("topups").select("credit").eq("user_id", user.id).in("status", ["pending","under_review","processing"]),
    sb.from("topups").select("id,method_name,amount,credit,currency_code,exchange_rate_snapshot,status,created_at,txn").eq("user_id",user.id).gte("created_at",r.gte).lt("created_at",r.lt).order("created_at",{ascending:false}).limit(200),
    getSypRate(),
  ]);
  const all = (data ?? []) as Row[];
  const count: Record<string, number> = {};
  let purchases = 0, deposits = 0;
  for (const x of all) {
    count[x.kind] = (count[x.kind] ?? 0) + 1;
    if (x.kind === "order") purchases += Math.abs(Number(x.amount));
    if (x.kind === "deposit" || x.kind === "topup") deposits += Number(x.amount);
  }
  const waiting = (pending ?? []).reduce((s, x) => s + Number(x.credit), 0);
  const rows = (r.kind ? all.filter((x) => x.kind === r.kind) : all).slice(0, SHOW);
  const balance = Number(p?.balance ?? 0);
  const currency = p?.preferred_currency === "SYP" ? "SYP" : "USD";
  const display = (value: number) => currency === "SYP" && rate <= 0 ? "سعر الصرف غير متاح" : currency === "SYP" ? fmtSyp(value * rate, t("ل.س")) : fmtUsd(value);

  const href = (kind: string | null) => `/account/wallet?from=${r.from}&to=${r.to}${kind ? `&kind=${kind}` : ""}`;
  const stats: [string, number][] = [[t("رصيدك الحالي"), balance], [t("إجمالي المشتريات"), purchases], [t("إجمالي الإيداعات"), deposits], [t("إيداعات قيد المراجعة"), waiting]];

  return (
    <div>
      <PageHead title={t("محفظتي")} icon="wallet" back="/" />

      <div className="stat-grid">
        {stats.map(([label, v]) => (
          <div className="stat-card" key={label}>
            <small>{label}</small><strong>{display(v)}</strong>
          </div>
        ))}
      </div>

      <form className="filters-form" action="/account/wallet">
        <label className="date-field">{t("إلى تاريخ")}<input type="date" name="to" defaultValue={r.to} /></label>
        <label className="date-field">{t("من تاريخ")}<input type="date" name="from" defaultValue={r.from} /></label>
        {r.kind && <input type="hidden" name="kind" value={r.kind} />}
        <button className="btn-ghost" style={{ height: 46 }}>{t("تطبيق")}</button>
        <Link href="/account/wallet/deposit" className="btn-solid"><Icon name="plus" size={18} />{t("إيداع")}</Link>
      </form>

      <section style={{ marginTop: 24 }}>
        <h2 style={{ margin: "6px 0 12px", fontSize: 20, fontWeight: 800 }}>سجل شحن الرصيد</h2>
        {!depositRows?.length ? <div className="empty-state"><Icon name="wallet" size={56}/><b>لا توجد عمليات شحن ضمن الفترة المحددة</b></div> :
          <div className="tx-list">
            {(depositRows as DepositRow[]).map((d) => {
              const statusLabel = d.status === "completed" || d.status === "approved" ? "مقبول" : d.status === "rejected" ? "مرفوض" : "قيد المراجعة";
              const sourceAmount = `${Number(d.amount).toLocaleString("en-US",{maximumFractionDigits:2})} ${d.currency_code}`;
              return <article className="tx-row" key={d.id}>
                <div className="min-w-0"><b>{d.method_name}</b><p>{fmtDateTime(d.created_at)}</p><p className="text-xs text-muted">رقم العملية: <span dir="ltr">{d.txn}</span></p><p className="text-xs text-muted">المبلغ المحوّل: {sourceAmount} · سعر الصرف: {Number(d.exchange_rate_snapshot).toLocaleString("en-US")}</p></div>
                <div className="tx-amt"><b>+{display(Number(d.credit))}</b><small className={d.status==="rejected"?"neg":d.status==="completed"||d.status==="approved"?"pos":""}>{statusLabel}</small></div>
              </article>;
            })}
          </div>}
      </section>

      <h2 style={{ margin: "6px 0 0", fontSize: 20, fontWeight: 800 }}>{t("سجل المعاملات")}</h2>
      <div className="chip-row" role="group" aria-label={t("نوع الحركة")}>
        <Link href={href(null)} className="chip" aria-current={!r.kind}>{t("الكل")} <span className="count">{all.length}</span></Link>
        {KINDS.map((k) => <Link key={k} href={href(k)} className="chip" aria-current={r.kind === k}>{t(KIND_LABEL[k])} <span className="count">{count[k] ?? 0}</span></Link>)}
      </div>
      <div className="tx-toolbar">
        <span className="btn-ghost" style={{ cursor: "default" }}>{t("الإجمالي المعروض")}: {display(rows.reduce((s, x) => s + Number(x.amount), 0))}</span>
        <a className="btn-ghost" href={`/account/wallet/export?from=${r.from}&to=${r.to}${r.kind ? `&kind=${r.kind}` : ""}`}><Icon name="download" size={16} />{t("تصدير إكسل")}</a>
      </div>

      {error ? <div className="empty-state"><b>{t("تعذّر تحميل السجل")}</b><span>{t("حاول مجدداً بعد قليل")}</span></div> :
        !rows.length ? <div className="empty-state"><Icon name="clipboard" size={92} /><b>{t("لا توجد عناصر")}</b></div> :
        <div className="tx-list">
          {rows.map((x) => {
            const amt = Number(x.amount);
            return (
              <div className="tx-row" key={x.id}>
                <div><b>{t(KIND_LABEL[x.kind] ?? x.kind)}</b><p>{x.note || "—"}</p><p>{fmtDateTime(x.created_at)}</p></div>
                <div className={`tx-amt ${amt < 0 ? "neg" : "pos"}`}>{amt > 0 ? "+" : ""}{display(amt)}{x.balance_after != null && <small>{t("الرصيد بعد الحركة")}: {display(Number(x.balance_after))}</small>}</div>
              </div>
            );
          })}
          {(r.kind ? all.filter((x) => x.kind === r.kind).length : all.length) > SHOW && <p style={{ textAlign: "center", color: "var(--muted)", fontSize: 12 }}>{t("يُعرض آخر")} {SHOW} {t("حركة. ضيّق نطاق التاريخ أو صدّر الملف لرؤية الكل.")}</p>}
        </div>}
    </div>
  );
}
