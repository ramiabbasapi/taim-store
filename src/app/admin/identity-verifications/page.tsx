import { requirePermission } from "@/lib/auth";
import { Empty } from "@/components/ui";
import { reviewIdentityVerification } from "./actions";
export const dynamic="force-dynamic";
const labels:Record<string,string>={national_id:"هوية بلد آخر",syrian_id:"هوية سورية",passport:"جواز سفر",driving_license:"رخصة قيادة",other:"وثيقة أخرى"};
export default async function IdentityVerificationsPage({searchParams}:{searchParams:Promise<{status?:string}>}){
 const {sb}=await requirePermission("users.manage");const {status="pending"}=await searchParams;const selected=["pending","approved","rejected"].includes(status)?status:"pending";
 const {data,error}=await sb.from("identity_verifications").select("id,user_id,document_type,national_id,full_name,additional_info,front_path,back_path,selfie_path,status,review_note,created_at,profiles!identity_verifications_user_id_fkey(name,email)").eq("status",selected).order("created_at",{ascending:false}).limit(100);
 if(error)return <Empty title="تعذر تحميل طلبات التوثيق" hint={error.message}/>;
 const rows=data||[];const paths=rows.flatMap(r=>[r.front_path,r.back_path,r.selfie_path]);
 const signed=paths.length?await sb.storage.from("identity-documents").createSignedUrls(paths,300):{data:[]};
 const urlMap=new Map((signed.data||[]).filter(x=>x.path&&x.signedUrl).map(x=>[x.path!,x.signedUrl!]));
 return <main className="space-y-5 py-6" dir="rtl">
  <header><p className="text-sm font-semibold text-acc">TAIM STORE / IDENTITY</p><h1 className="mt-1 text-3xl font-bold">توثيق الهوية</h1><p className="mt-2 text-sm text-muted">المستندات سرية ولا تظهر إلا للإدارة المخوّلة. الموافقة الإدارية وحدها تمنح العلامة الزرقاء.</p></header>
  <nav className="flex flex-wrap gap-2">{[["pending","قيد المراجعة"],["approved","مقبول"],["rejected","مرفوض"]].map(([key,label])=><a key={key} href={"/admin/identity-verifications?status="+key} className={"rounded-xl border px-4 py-2 text-sm "+(selected===key?"border-acc bg-acc/10 text-acc":"border-line")}>{label}</a>)}</nav>
  {!rows.length?<Empty title="لا توجد طلبات في هذه الفئة"/>:rows.map(r=>{
   const profile=Array.isArray(r.profiles)?r.profiles[0]:r.profiles;
   const docs=[["الوجه الأمامي",r.front_path],["الوجه الخلفي",r.back_path],["الصورة الشخصية",r.selfie_path]] as const;
   return <article key={r.id} className="space-y-3 rounded-2xl border border-line bg-panel p-5">
    <div className="flex flex-wrap justify-between gap-2"><div><h2 className="font-bold">{r.full_name}</h2><p className="text-xs text-muted">{profile?.email||profile?.name||r.user_id} · {new Date(r.created_at).toLocaleString("ar")}</p></div><span className="rounded-full bg-sky-500/10 px-3 py-1 text-xs text-sky-400">{labels[r.document_type]||r.document_type}</span></div>
    <div className="grid gap-2 text-sm sm:grid-cols-2"><p>الرقم الوطني: <b dir="ltr">{r.national_id}</b></p><p>الاسم كما في الوثيقة: <b>{r.full_name}</b></p>{r.additional_info&&<p className="sm:col-span-2">معلومات إضافية: {r.additional_info}</p>}</div>
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">{docs.map(([label,path])=>{const url=urlMap.get(path);return <div key={path} className="space-y-1"><p className="text-xs text-muted">{label}</p>{url?<a href={url} target="_blank" rel="noreferrer"><img src={url} alt={label} className="max-h-64 w-full rounded-xl border border-line object-contain"/></a>:<p className="text-xs text-red-400">تعذر إنشاء رابط آمن للصورة</p>}</div>})}</div>
    {r.review_note&&<p className="text-sm text-muted">ملاحظة الإدارة: {r.review_note}</p>}
    {selected==="pending"&&<div className="grid gap-2 sm:grid-cols-[1fr_auto_auto]"><input form={`reject-${r.id}`} name="note" maxLength={500} placeholder="سبب الرفض (إلزامي عند الرفض)" className="field"/><form action={reviewIdentityVerification}><input type="hidden" name="id" value={r.id}/><input type="hidden" name="approve" value="true"/><button type="submit" className="w-full rounded-xl bg-emerald-600 px-4 py-2 font-bold text-white">موافقة وتوثيق الحساب</button></form><form id={`reject-${r.id}`} action={reviewIdentityVerification}><input type="hidden" name="id" value={r.id}/><input type="hidden" name="approve" value="false"/><button type="submit" className="rounded-xl border border-red-500/40 px-4 py-2 font-bold text-red-500">رفض الطلب</button></form></div>}
   </article>;
  })}
 </main>;
}
