import { randomUUID } from "node:crypto";
import { requirePermission } from "@/lib/auth";
import { Card,Empty } from "@/components/ui";
import { setUserState } from "./actions";
import { GiftBalanceForm } from "./GiftBalanceForm";
export const dynamic="force-dynamic";
export default async function AdminUsers({searchParams}:{searchParams:Promise<{q?:string}>}){
 const {sb}=await requirePermission("users.view"); const {q=""}=await searchParams; const term=q.trim().slice(0,80).replace(/[%,()\.]/g, "");
 let query=sb.from("profiles").select("id,name,email,phone,balance,preferred_currency,is_admin,banned,frozen,vip_level,is_wholesale,created_at").order("created_at",{ascending:false}).limit(100);
 if(term) query=query.or(`name.ilike.%${term}%,email.ilike.%${term}%,phone.ilike.%${term}%`);
 const {data,error}=await query;
 return <main className="space-y-4 py-6" dir="rtl"><header><p className="text-sm text-acc">TAIM STORE / ADMIN</p><h1 className="text-3xl font-bold">إدارة المستخدمين</h1><p className="mt-1 text-sm text-muted">عرض آخر 100 حساب أو البحث بالاسم والبريد والهاتف. لا تعرض هذه الصفحة أسرار المصادقة.</p></header>
 <form className="flex gap-2"><input name="q" defaultValue={term} placeholder="بحث بالاسم أو البريد أو الهاتف" className="field flex-1"/><button className="rounded-xl bg-acc px-4 font-bold text-white">بحث</button></form>
 {error?<Empty title="تعذر تحميل المستخدمين" hint={error.message}/>:!data?.length?<Empty title="لا توجد نتائج"/>:<section className="space-y-3">{data.map(u=><Card key={u.id} className="space-y-3"><div className="flex flex-wrap items-start justify-between gap-2"><div><b>{u.name||"بدون اسم"}</b><p className="text-sm text-muted">{u.email||"—"} · {u.phone||"—"}</p><p className="mt-1 text-xs text-muted" dir="ltr">{u.id}</p></div><div className="text-start text-sm"><p>الرصيد الأساسي: <b dir="ltr">${Number(u.balance).toFixed(2)}</b></p><p>عملة العرض: <b>{u.preferred_currency==="SYP"?"الليرة السورية":"الدولار الأمريكي"}</b></p><p>VIP {u.vip_level||1} {u.is_wholesale?"· تاجر جملة":""}</p><p className={`mt-1 inline-flex rounded-full px-3 py-1 text-xs font-bold ${u.is_admin?"bg-violet-500/15 text-violet-300":"bg-sky-500/10 text-sky-300"}`}>{u.is_admin?"مدير المتجر · ADMIN":"مستخدم عادي · CUSTOMER"}</p><p className="text-xs text-muted">{u.banned?"محظور":u.frozen?"مجمّد":"حالة الحساب: نشط"}</p></div></div>
 {!u.is_admin&&<><GiftBalanceForm userId={u.id} idempotencyKey={randomUUID()}/><form action={setUserState} className="grid gap-2 border-t border-line pt-3 sm:grid-cols-2"><input type="hidden" name="user_id" value={u.id}/><label className="flex items-center gap-2 text-sm"><input type="checkbox" name="banned" defaultChecked={u.banned}/> حظر الحساب</label><label className="flex items-center gap-2 text-sm"><input type="checkbox" name="frozen" defaultChecked={u.frozen}/> تجميد الحساب</label><input name="note" maxLength={500} placeholder="ملاحظة إدارية (اختيارية)" className="field sm:col-span-2"/><button className="rounded-xl bg-acc px-4 py-2 font-bold text-white sm:col-span-2">حفظ حالة الحساب</button></form></> }
 </Card>)}</section>}</main>;
}
