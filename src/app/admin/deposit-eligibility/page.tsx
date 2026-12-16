import { requirePermission } from "@/lib/auth";
import { Card,Empty } from "@/components/ui";
import { saveDepositEligibility } from "./actions";
export const dynamic="force-dynamic";
const categories=[{key:"verified",title:"الحسابات الموثّقة",desc:"الحسابات التي وافقت الإدارة على توثيق هويتها."},{key:"unverified",title:"الحسابات غير الموثّقة",desc:"الحسابات التي لم تحصل على توثيق وليس لديها طلب قيد المراجعة."},{key:"pending",title:"طلبات التوثيق قيد المراجعة",desc:"فئة مستقلة لحين اتخاذ الإدارة قرار القبول أو الرفض."}] as const;
export default async function DepositEligibilityPage(){
 const {sb}=await requirePermission("finance.manage");
 const [{data:methods,error},{data:settings},{data:access}]=await Promise.all([
  sb.from("topup_methods").select("id,name,currency,active").order("sort").order("id"),
  sb.from("verification_deposit_settings").select("verification_status,configured"),
  sb.from("verification_deposit_methods").select("verification_status,method_id,enabled")
 ]);
 if(error)return <Empty title="تعذر تحميل وسائل الإيداع" hint={error.message}/>;
 return <main className="space-y-5 py-6" dir="rtl">
  <header><p className="text-sm font-semibold text-acc">TAIM STORE / DEPOSIT ACCESS</p><h1 className="mt-1 text-3xl font-bold">تحديد وسائل الإيداع للحسابات</h1><p className="mt-2 text-sm text-muted">عند ترك فئة غير مهيأة، تبقى وسائل الإيداع الحالية متاحة لها كما هي. عند تفعيل التحديد، لن تظهر ولن تقبل إلا الوسائل المحددة. الطلبات قيد المراجعة لها إعداد مستقل.</p></header>
  {categories.map(category=>{const setting=settings?.find(x=>x.verification_status===category.key);const selected=new Set((access||[]).filter(x=>x.verification_status===category.key&&x.enabled).map(x=>Number(x.method_id)));
   return <Card key={category.key} className="space-y-3"><div><h2 className="text-xl font-bold">{category.title}</h2><p className="mt-1 text-sm text-muted">{category.desc}</p></div>
    <form action={saveDepositEligibility} className="space-y-3"><input type="hidden" name="verification_status" value={category.key}/>
     <label className="flex items-start gap-2 rounded-xl border border-line p-3 text-sm"><input type="checkbox" name="configured" defaultChecked={setting?.configured===true} className="mt-1"/><span><b>تفعيل القيود لهذه الفئة</b><span className="mt-1 block text-xs text-muted">إذا لم تفعّلها، تبقى الوسائل الحالية متاحة دون تغيير.</span></span></label>
     {!methods?.length?<p className="text-sm text-muted">لا توجد وسائل إيداع مضافة حالياً.</p>:<div className="grid gap-2 sm:grid-cols-2">{methods.map(m=><label key={m.id} className="flex items-center justify-between gap-3 rounded-xl border border-line p-3 text-sm"><span><b>{m.name}</b><span className="ms-2 text-xs text-muted">{m.currency} · {m.active?"مفعّلة":"معطّلة"}</span></span><input type="checkbox" name="method_id" value={m.id} defaultChecked={selected.has(Number(m.id))}/></label>)}</div>}
     <button className="rounded-xl bg-acc px-5 py-3 font-bold text-white">حفظ وسائل هذه الفئة</button>
    </form></Card>;
  })}
 </main>;
}
