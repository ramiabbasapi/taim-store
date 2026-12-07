"use server";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth";
export async function setUserState(formData:FormData){
 const {sb}=await requirePermission("users.manage");
 const id=String(formData.get("user_id")||"");
 if(!/^[0-9a-f-]{36}$/i.test(id)) throw new Error("معرّف المستخدم غير صالح");
 const banned=formData.get("banned")==="on";
 const frozen=formData.get("frozen")==="on";
 const note=String(formData.get("note")||"").slice(0,500);
 const {error}=await sb.rpc("admin_set_user_state",{p_user:id,p_banned:banned,p_frozen:frozen,p_note:note});
 if(error) throw new Error(error.message);
 revalidatePath("/admin/users");
}
