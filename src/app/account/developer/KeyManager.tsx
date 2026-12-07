"use client";
import { useState, useTransition } from "react";
import { createMerchantKey, revokeMerchantKey } from "./actions";

type KeyRow = { id: string; label: string; key_prefix: string; scopes: string[]; active: boolean; created_at: string; last_used_at: string | null };
export default function KeyManager({ keys }: { keys: KeyRow[] }) {
  const [label, setLabel] = useState("Integration");
  const [orders, setOrders] = useState(false);
  const [issued, setIssued] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  function create() { setError(""); setIssued(null); start(async () => { try { const r = await createMerchantKey(label, orders); setIssued(r.token); } catch (e) { setError(e instanceof Error ? e.message : "حدث خطأ"); } }); }
  function revoke(id: string) { setError(""); start(async () => { try { await revokeMerchantKey(id); } catch (e) { setError(e instanceof Error ? e.message : "حدث خطأ"); } }); }
  return <div className="space-y-4" dir="rtl">
    <section className="rounded-3xl border-[1.5px] border-line bg-panel p-4 space-y-3">
      <h2 className="text-lg font-bold">إنشاء مفتاح API</h2>
      <p className="text-sm text-muted">المفاتيح الجديدة للقراءة فقط. لا تسمح بإنشاء الطلبات أو الخصم من المحفظة.</p>
      <input className="field w-full" value={label} onChange={e=>setLabel(e.target.value)} maxLength={60} placeholder="اسم التكامل" />
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={orders} onChange={e=>setOrders(e.target.checked)}/> السماح بقراءة طلباتي عبر API</label>
      <button disabled={busy} onClick={create} className="rounded-xl bg-acc px-4 py-2 font-bold text-white">{busy?"جارٍ الإنشاء…":"إنشاء مفتاح"}</button>
      {issued && <div className="rounded-xl border border-emerald-500/40 p-3"><b className="text-emerald-600">انسخ المفتاح الآن؛ لن يظهر مجدداً.</b><code className="mt-2 block break-all text-xs" dir="ltr">{issued}</code><button className="mt-2 rounded-lg border px-3 py-1 text-sm" onClick={()=>navigator.clipboard.writeText(issued)}>نسخ المفتاح</button></div>}
      {error && <p className="text-sm text-red-500">{error}</p>}
    </section>
    <section className="space-y-3"><h2 className="text-lg font-bold">مفاتيحي</h2>{keys.length===0?<p className="text-sm text-muted">لا توجد مفاتيح بعد.</p>:keys.map(k=><div key={k.id} className="rounded-3xl border-[1.5px] border-line bg-panel p-4 flex flex-wrap items-center justify-between gap-3"><div><b>{k.label}</b><p className="text-xs text-muted" dir="ltr">{k.key_prefix}••••••</p><p className="text-xs text-muted">{k.scopes.join(" · ")} · {k.active?"فعال":"ملغى"}</p><p className="text-xs text-muted">آخر استخدام: {k.last_used_at?new Date(k.last_used_at).toLocaleString("ar"):"لم يستخدم"}</p></div>{k.active&&<button disabled={busy} onClick={()=>revoke(k.id)} className="rounded-lg border border-red-500/40 px-3 py-2 text-sm text-red-500">إلغاء المفتاح</button>}</div>)}</section>
  </div>;
}
