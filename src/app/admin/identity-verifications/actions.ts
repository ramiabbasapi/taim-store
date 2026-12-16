"use server";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth";
export async function reviewIdentityVerification(formData:FormData){
 const {sb}=await requirePermission("users.manage");
 const id=String(formData.get("id")||"");const approve=formData.get("approve")==="true";const note=String(formData.get("note")||"").trim().slice(0,500);
 if(!/^[0-9a-f-]{36}$/i.test(id))throw new Error("طلب التوثيق غير صالح");
 if(!approve&&note.length<3)throw new Error("اكتب سبباً واضحاً لرفض طلب التوثيق");
 const {error}=await sb.rpc("admin_review_identity_verification",{p_id:id,p_approve:approve,p_note:note});
 if(error)throw new Error(error.message==="NOT_PENDING"?"تمت مراجعة هذا الطلب مسبقاً":"تعذرت مراجعة طلب التوثيق");
 revalidatePath("/admin/identity-verifications");revalidatePath("/admin/users");revalidatePath("/");
}
