"use server";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth";
const statuses=["verified","unverified","pending"] as const;
export async function saveDepositEligibility(formData:FormData){
 const {sb,user}=await requirePermission("finance.manage");const status=String(formData.get("verification_status")||"");
 if(!statuses.includes(status as typeof statuses[number]))throw new Error("فئة الحساب غير صالحة");
 const configured=formData.get("configured")==="on";
 const methodIds=[...new Set(formData.getAll("method_id").map(Number).filter(x=>Number.isSafeInteger(x)&&x>0))];
 const {error:settingError}=await sb.from("verification_deposit_settings").upsert({verification_status:status,configured,updated_at:new Date().toISOString(),updated_by:user.id},{onConflict:"verification_status"});
 if(settingError)throw new Error("تعذر حفظ إعداد الفئة");
 const {error:deleteError}=await sb.from("verification_deposit_methods").delete().eq("verification_status",status);
 if(deleteError)throw new Error("تم حفظ حالة الفئة لكن تعذر تحديث قائمة الوسائل");
 if(methodIds.length){const {error}=await sb.from("verification_deposit_methods").insert(methodIds.map(method_id=>({verification_status:status,method_id,enabled:true,updated_at:new Date().toISOString()})));if(error)throw new Error("تعذر حفظ وسائل الإيداع المختارة");}
 revalidatePath("/admin/deposit-eligibility");revalidatePath("/account/wallet/deposit");
}
