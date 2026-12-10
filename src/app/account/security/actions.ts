"use server";
import {revalidatePath} from "next/cache";
import {redirect} from "next/navigation";
import {requireUser} from "@/lib/auth";

export async function updateProfile(formData: FormData) {
 const {sb,user}=await requireUser();
 const name=String(formData.get("name")||"").trim().slice(0,100);
 const phone=String(formData.get("phone")||"").trim().slice(0,40);
 const preferred_language=String(formData.get("preferred_language")||"ar").trim();
 const preferred_theme="dark";
 const preferred_currency=String(formData.get("preferred_currency")||"USD").trim();
 if(name.length<2)redirect("/account/security?error=invalid-name");
 if(!["ar","en"].includes(preferred_language))redirect("/account/security?error=invalid-language");
 if(!["USD","SYP"].includes(preferred_currency))redirect("/account/security?error=invalid-currency");
 const {error}=await sb.from("profiles").update({name,phone,preferred_language,preferred_theme,preferred_currency}).eq("id",user.id);
 if(error)redirect("/account/security?error=profile-save");
 revalidatePath("/account/security");
 revalidatePath("/");
 redirect("/account/security?saved=1");
}

type ActionState={error?:string;ok?:string}|undefined;
export async function beginTotpEnrollment():Promise<{id:string;qrCode:string;secret:string}|{error:string}>{
 const {sb}=await requireUser();
 const {data,error}=await sb.auth.mfa.enroll({factorType:"totp",friendlyName:"TAIM STORE"});
 if(error||!data?.totp?.qr_code||!data?.totp?.secret) return {error:"تعذر إنشاء رمز المصادقة. حاول مجدداً."};
 return {id:data.id,qrCode:data.totp.qr_code,secret:data.totp.secret};
}
export async function verifyTotpEnrollment(_:ActionState,formData:FormData):Promise<ActionState>{
 const {sb}=await requireUser();const factorId=String(formData.get("factor_id")||"");const code=String(formData.get("code")||"").replace(/\s/g,"");
 if(!factorId||!/^\d{6}$/.test(code))return {error:"أدخل رمزاً صحيحاً من 6 أرقام"};
 const {data:challenge,error:challengeError}=await sb.auth.mfa.challenge({factorId});
 if(challengeError||!challenge?.id)return {error:"تعذر بدء التحقق. أعد المحاولة."};
 const {error}=await sb.auth.mfa.verify({factorId,challengeId:challenge.id,code});
 if(error)return {error:"الرمز غير صحيح أو انتهت صلاحيته. تحقق من ساعة جهازك وحاول مجدداً."};
 revalidatePath("/account/security");return {ok:"تم تفعيل المصادقة الثنائية بنجاح."};
}
export async function removeTotp(formData:FormData){
 const {sb}=await requireUser();const factorId=String(formData.get("factor_id")||"");if(!factorId)throw new Error("عامل المصادقة غير صالح");
 const {error}=await sb.auth.mfa.unenroll({factorId});if(error)throw new Error("تعذر إلغاء المصادقة الثنائية. قد تحتاج إلى إعادة التحقق أولاً.");
 revalidatePath("/account/security");
}

export async function completeTotpChallenge(_:ActionState,formData:FormData):Promise<ActionState>{
 const {sb}=await requireUser();const factorId=String(formData.get("factor_id")||"");const code=String(formData.get("code")||"").replace(/\s/g,"");
 if(!factorId||!/^\d{6}$/.test(code))return {error:"أدخل رمزاً صحيحاً من 6 أرقام"};
 const {data:challenge,error:challengeError}=await sb.auth.mfa.challenge({factorId});
 if(challengeError||!challenge?.id)return {error:"تعذر بدء التحقق. أعد المحاولة."};
 const {error}=await sb.auth.mfa.verify({factorId,challengeId:challenge.id,code});
 if(error)return {error:"رمز التحقق غير صحيح أو منتهي الصلاحية."};
 revalidatePath("/account/security");return {ok:"تم التحقق من هويتك ورفع مستوى الجلسة."};
}
