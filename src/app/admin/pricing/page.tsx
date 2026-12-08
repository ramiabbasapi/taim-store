import { requirePermission } from "@/lib/auth";
import { updateExchangeRate, updateVipLevel, updateCurrency } from "./actions";

export const dynamic = "force-dynamic";

type CurrencyRow = {code:string;name_ar:string;enabled:boolean;is_default:boolean};
type RateRow = {id:number;rate:number|string;effective_at:string;note:string|null};
type VipLevelRow = {level:number;name_ar:string;wholesale_only:boolean;discount_percent:number|string;lifetime_spend_usd:number|string;enabled:boolean};

export default async function AdminPricingPage() {
  const { sb } = await requirePermission("prices.manage");
  const [{ data: currencyData, error: currencyError }, { data: rateData, error: ratesError },
    { data: levelData, error: levelsError }] = await Promise.all([
      sb.from("supported_currencies").select("*").order("code"),
      sb.from("exchange_rates").select("id,rate,effective_at,note").order("effective_at", { ascending: false }).limit(20),
      sb.from("vip_levels").select("*").order("level"),
    ]);
  const currencies = currencyData as CurrencyRow[] | null;
  const rates = rateData as RateRow[] | null;
  const levels = levelData as VipLevelRow[] | null;
  if (currencyError || ratesError || levelsError) {
    throw new Error("تعذر تحميل إعدادات العملات وVIP. تأكد من تطبيق Migration 006.");
  }
  const latest = rates?.[0];
  return <main className="space-y-7 py-6" dir="rtl">
    <header>
      <p className="text-sm font-semibold text-acc">TAIM STORE / ADMIN</p>
      <h1 className="mt-1 text-3xl font-bold">العملات ومستويات VIP</h1>
      <p className="mt-2 text-sm text-muted">إعدادات العملة الأساسية بالدولار، وسجل أسعار الصرف، وخصومات المستويات.</p>
    </header>

    <section className="rounded-2xl border border-line bg-panel p-5">
      <h2 className="text-xl font-bold">العملات المفعّلة</h2>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {currencies?.map((c) => <div key={c.code} className="rounded-xl border border-line p-4">
          <div className="flex items-center justify-between"><b>{c.name_ar}</b><span className="text-xs text-muted" dir="ltr">{c.code}</span></div>
          <p className="mt-2 text-sm text-muted">{c.enabled ? "مفعّلة" : "معطّلة"} · {c.is_default ? "العملة الافتراضية" : "عملة إضافية"}</p>
          <form action={updateCurrency} className="mt-3 flex flex-wrap items-center gap-3 text-sm">
            <input type="hidden" name="code" value={c.code}/>
            <label className="flex items-center gap-1"><input type="checkbox" name="enabled" defaultChecked={c.enabled}/> مفعّلة</label>
            <label className="flex items-center gap-1"><input type="checkbox" name="is_default" defaultChecked={c.is_default}/> افتراضية</label>
            <button className="rounded-lg border border-line px-3 py-1.5">حفظ العملة</button>
          </form>
        </div>)}
      </div>
      <div className="mt-5 rounded-xl bg-black/5 p-4 dark:bg-white/5">
        <p className="text-sm text-muted">آخر سعر صرف محفوظ</p>
        <p className="mt-1 text-2xl font-bold" dir="ltr">1 USD = {latest ? Number(latest.rate).toLocaleString("en-US") : "—"} SYP</p>
        <form action={updateExchangeRate} className="mt-4 grid gap-3 md:grid-cols-[1fr_2fr_auto]">
          <label className="text-sm">سعر الصرف<input name="rate" type="number" step="0.000001" min="0.000001" required className="field mt-1" placeholder="12000"/></label>
          <label className="text-sm">ملاحظة التغيير<input name="note" maxLength={500} className="field mt-1" placeholder="سبب تعديل سعر الصرف"/></label>
          <button className="self-end rounded-xl bg-acc px-5 py-3 font-bold text-white">حفظ السعر</button>
        </form>
      </div>
      <h3 className="mt-5 font-bold">سجل تغييرات الصرف</h3>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full text-right text-sm"><thead><tr className="border-b border-line text-muted"><th className="p-2">السعر</th><th className="p-2">التاريخ</th><th className="p-2">الملاحظة</th></tr></thead>
          <tbody>{rates?.map((r) => <tr key={r.id} className="border-b border-line"><td className="p-2 font-semibold" dir="ltr">{Number(r.rate).toLocaleString("en-US")}</td><td className="p-2">{new Date(r.effective_at).toLocaleString("ar")}</td><td className="p-2">{r.note || "—"}</td></tr>)}</tbody>
        </table>
      </div>
    </section>

    <section className="rounded-2xl border border-line bg-panel p-5">
      <h2 className="text-xl font-bold">إعداد مستويات VIP</h2>
      <p className="mt-1 text-sm text-muted">المستوى السادس مخصص لتجار الجملة. القيم الافتراضية أولية وقابلة للتعديل.</p>
      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        {levels?.map((v) => <form key={v.level} action={updateVipLevel} className="rounded-xl border border-line p-4">
          <input type="hidden" name="level" value={v.level}/>
          <div className="mb-3 flex items-center justify-between"><b>{v.name_ar}</b><span className="text-xs text-muted">Level {v.level}{v.wholesale_only ? " · تجار الجملة" : ""}</span></div>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-sm">الخصم %<input name="discount" type="number" step="0.01" min="0" max="100" defaultValue={v.discount_percent} className="field mt-1"/></label>
            <label className="text-sm">إنفاق الترقية بالدولار<input name="spend" type="number" step="0.01" min="0" defaultValue={v.lifetime_spend_usd} className="field mt-1"/></label>
          </div>
          <label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" name="enabled" defaultChecked={v.enabled}/> تفعيل المستوى</label>
          <button className="mt-3 rounded-lg bg-acc px-4 py-2 text-sm font-bold text-white">حفظ المستوى</button>
        </form>)}
      </div>
    </section>
  </main>;
}
