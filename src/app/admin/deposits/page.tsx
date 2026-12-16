import { requirePermission } from "@/lib/auth";
import { reviewDeposit } from "./actions";

export const dynamic = "force-dynamic";

type ProfileRow = { name:string|null; email:string|null };
type DepositRow = { id:number; user_id:string; method_name:string; txn:string; amount:number|string; credit:number|string; currency_code:string; exchange_rate_snapshot:number|string; image_path:string|null; status:string; note:string|null; created_at:string; payment_url:string|null; provider_ref:string|null; profiles:ProfileRow|ProfileRow[]|null };

export default async function AdminDepositsPage() {
  const { sb } = await requirePermission("payments.review");
  const { data, error } = await sb.from("topups")
    .select("id,user_id,method_name,txn,amount,credit,currency_code,exchange_rate_snapshot,image_path,status,note,created_at,payment_url,profiles:profiles!topups_user_id_fkey(name,email)")
    .order("id", { ascending: false }).limit(100);
  if (error) {
    console.error("[admin/deposits] Failed to load topups:", { code: error.code, message: error.message, details: error.details, hint: error.hint });
    throw new Error("تعذر تحميل طلبات الإيداع. يرجى مراجعة سجل الخادم لمعرفة السبب.");
  }

  const rows = data as DepositRow[] | null;
  const proofPaths = (rows ?? []).flatMap((row) => row.image_path ? [row.image_path] : []);
  const signed = proofPaths.length ? await sb.storage.from("deposit-proofs").createSignedUrls(proofPaths, 300) : { data: [] };
  const proofMap = new Map<string, string>();
  for (const proof of signed.data ?? []) {
    if (proof.path && proof.signedUrl) proofMap.set(proof.path, proof.signedUrl);
  }
  return <div className="space-y-5 py-6" dir="rtl">
    <header><p className="text-sm font-semibold text-acc">TAIM STORE / ADMIN</p><h1 className="mt-1 text-3xl font-bold">مراجعة الإيداعات</h1><p className="mt-2 text-sm text-muted">مراجعة إثباتات التحويل وإضافة الرصيد بالدولار عند الموافقة فقط.</p></header>
    {!rows?.length && <div className="rounded-2xl border border-dashed border-line p-8 text-center text-muted">لا توجد طلبات إيداع.</div>}
    {rows?.map((d) => {const profile=Array.isArray(d.profiles)?d.profiles[0]:d.profiles;const proofUrl=d.image_path?proofMap.get(d.image_path):undefined;return <article key={d.id} className="space-y-3 rounded-2xl border border-line bg-panel p-5">
      <div className="flex flex-wrap justify-between gap-2"><div><h2 className="font-bold">إيداع #{d.id} · {d.method_name}</h2><p className="text-xs text-muted">{profile?.name || profile?.email || d.user_id} · {new Date(d.created_at).toLocaleString("ar")}</p></div><span className={`rounded-full px-3 py-1 text-xs ${d.status === "approved" ? "bg-emerald-500/10 text-emerald-500" : d.status === "rejected" ? "bg-red-500/10 text-red-500" : "bg-amber-500/10 text-amber-500"}`}>{d.status === "pending" ? "قيد المراجعة" : d.status === "approved" ? "مقبول" : "مرفوض"}</span></div>
      <div className="grid gap-2 text-sm sm:grid-cols-2"><p>المبلغ المحوّل: <b>{Number(d.amount).toLocaleString("en-US")} {d.currency_code}</b></p><p>الرصيد بالدولار: <b>{Number(d.credit).toFixed(3)} USD</b></p><p>رقم التحويل: <b dir="ltr">{d.txn}</b></p>{d.provider_ref && <p>مرجع المزود: <b dir="ltr">{d.provider_ref}</b></p>}<p>سعر الصرف المثبت: <b dir="ltr">{Number(d.exchange_rate_snapshot).toLocaleString("en-US")}</b></p></div>
      {proofUrl && <a className="inline-block text-sm font-semibold text-acc underline" href={proofUrl} target="_blank" rel="noreferrer">فتح إثبات التحويل (رابط مؤقت)</a>}
      {d.note && <p className="text-sm text-muted">ملاحظة سابقة: {d.note}</p>}{d.payment_url && <a className="inline-block text-sm font-semibold text-acc underline" href={d.payment_url} target="_blank" rel="noreferrer">رابط الدفع لدى المزود ↗</a>}
      {d.status === "pending" && <form action={reviewDeposit} className="grid gap-2 sm:grid-cols-[1fr_auto_auto]"><input type="hidden" name="id" value={d.id}/><input name="note" maxLength={500} placeholder="ملاحظة اختيارية" className="field"/><button name="approve" value="true" className="rounded-xl bg-emerald-600 px-4 py-2 font-bold text-white">موافقة وإضافة الرصيد</button><button name="approve" value="false" className="rounded-xl border border-red-500/40 px-4 py-2 font-bold text-red-500">رفض</button></form>}
    </article>;})}
  </div>;
}
