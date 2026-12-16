"use client";
import { useMemo, useState, type FormEvent } from "react";
import { createBrowserClient } from "@supabase/ssr";
import { cleanupIdentityUploads, submitIdentityVerification } from "./identity-actions";

const extensions:Record<string,string>={"image/jpeg":"jpg","image/png":"png","image/webp":"webp"};
async function validImage(file:File){
 if(file.size<1||file.size>5*1024*1024)return false;
 const bytes=new Uint8Array(await file.slice(0,12).arrayBuffer());
 const starts=(...xs:number[])=>xs.every((x,i)=>bytes[i]===x);
 if(file.type==="image/jpeg")return starts(0xff,0xd8,0xff);
 if(file.type==="image/png")return starts(0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a);
 if(file.type==="image/webp")return starts(0x52,0x49,0x46,0x46)&&bytes[8]===0x57&&bytes[9]===0x45&&bytes[10]===0x42&&bytes[11]===0x50;
 return false;
}

export function IdentityVerificationForm({userId}:{userId:string}){
 const supabase=useMemo(()=>createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!),[]);
 const [pending,setPending]=useState(false);
 const [error,setError]=useState("");
 const [progress,setProgress]=useState("");
 const handleSubmit=(event:FormEvent<HTMLFormElement>)=>{
  event.preventDefault();setError("");setProgress("");
  const form=new FormData(event.currentTarget);
  setPending(true);
  void (async()=>{
   const folder=crypto.randomUUID();
   const uploaded:string[]=[];
   try{
    const fields=[["front",form.get("front")],["back",form.get("back")],["selfie",form.get("selfie")]] as const;
    for(const [label,value] of fields){
     if(!(value instanceof File)||!await validImage(value))throw new Error("يجب أن تكون الصور الثلاث بصيغة JPG أو PNG أو WEBP وبحجم لا يتجاوز 5 ميغابايت لكل صورة.");
     const ext=extensions[value.type];
     const path=`${userId}/${folder}/${label}.${ext}`;
     setProgress(label==="front"?"جارٍ رفع الوجه الأمامي...":label==="back"?"جارٍ رفع الوجه الخلفي...":"جارٍ رفع الصورة الشخصية...");
     const {error:uploadError}=await supabase.storage.from("identity-documents").upload(path,value,{contentType:value.type,upsert:false,cacheControl:"3600"});
     if(uploadError)throw new Error("تعذر رفع إحدى الصور. تحقق من اتصالك وحاول مجدداً.");
     uploaded.push(path);
    }
   }catch(e){
    if(uploaded.length)await cleanupIdentityUploads(uploaded);
    setProgress("");setError(e instanceof Error?e.message:"تعذر رفع الصور.");setPending(false);return;
   }
   const payload=new FormData();
   for(const [key,value] of form.entries())if(typeof value==="string")payload.set(key,value);
   payload.set("front_path",uploaded[0]);payload.set("back_path",uploaded[1]);payload.set("selfie_path",uploaded[2]);
   setProgress("تم رفع الصور. جارٍ إرسال طلب التوثيق...");
   await submitIdentityVerification(payload);
   setPending(false);
  })();
 };
 return <form onSubmit={handleSubmit} className="mt-4 grid gap-3 sm:grid-cols-2">
  <label className="text-sm">نوع الوثيقة<select name="document_type" required className="field mt-1"><option value="syrian_id">هوية سورية</option><option value="national_id">هوية بلد آخر</option><option value="passport">جواز سفر</option><option value="driving_license">رخصة قيادة</option><option value="other">وثيقة أخرى</option></select></label>
  <label className="text-sm">الرقم الوطني / رقم الوثيقة<input name="national_id" required minLength={3} maxLength={80} className="field mt-1" autoComplete="off"/></label>
  <label className="text-sm sm:col-span-2">الاسم الكامل كما هو مكتوب على الوثيقة<input name="full_name" required minLength={2} maxLength={160} className="field mt-1" autoComplete="name"/></label>
  <label className="text-sm">صورة الوجه الأمامي للوثيقة<input name="front" type="file" accept="image/jpeg,image/png,image/webp" required className="field mt-1"/></label>
  <label className="text-sm">صورة الوجه الخلفي للوثيقة<input name="back" type="file" accept="image/jpeg,image/png,image/webp" required className="field mt-1"/></label>
  <label className="text-sm sm:col-span-2">صورة شخصية واضحة لك<input name="selfie" type="file" accept="image/jpeg,image/png,image/webp" required className="field mt-1"/></label>
  <label className="text-sm sm:col-span-2">معلومات إضافية (اختياري)<textarea name="additional_info" maxLength={1000} rows={3} className="field mt-1"/></label>
  <p className="text-xs leading-6 text-muted sm:col-span-2">صورك وبياناتك سرية ومحفوظة في مساحة تخزين خاصة. لا يستطيع المستخدمون الآخرون الاطلاع عليها، ويقتصر الوصول للمراجعة على الإدارة المخوّلة. علامة التوثيق لا تظهر قبل موافقة الإدارة.</p>
  {error&&<p role="alert" className="mg-msg err sm:col-span-2">{error}</p>}
  {progress&&<p role="status" className="mg-msg sm:col-span-2">{progress}</p>}
  <button className="btn-solid sm:col-span-2" disabled={pending}>{pending?"جارٍ تجهيز طلب التوثيق...":"إرسال طلب التوثيق للمراجعة"}</button>
 </form>;
}
