"use server";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth";
export async function assignRole(formData:FormData){
 const {sb}=await requirePermission("roles.manage");
 const user=String(formData.get("user_id")||""); const role=String(formData.get("role")||""); const grant=formData.get("grant")==="true";
 if(!/^[0-9a-f-]{36}$/i.test(user)||!/^[a-z_]{3,30}$/.test(role)||role==="super_admin") throw new Error("بيانات الدور غير صالحة");
 const {error}=await sb.rpc("admin_assign_role",{p_user:user,p_role:role,p_grant:grant});
 if(error) throw new Error(error.message.includes("PROTECTED")?"لا يمكن تعديل حساب أو دور المدير العام":"تعذر تحديث الدور");
 revalidatePath("/admin/roles"); revalidatePath("/admin/users");
}
export async function setRolePermission(formData:FormData){
 const {sb}=await requirePermission("roles.manage"); const role=String(formData.get("role")||""); const permission=String(formData.get("permission")||""); const enabled=formData.get("enabled")==="true";
 if(!/^[a-z_]{3,30}$/.test(role)||role==="super_admin"||!/^[a-z_.]{3,60}$/.test(permission)) throw new Error("صلاحية غير صالحة");
 const result=enabled?await sb.from("role_permissions").insert({role_code:role,permission_code:permission}):await sb.from("role_permissions").delete().eq("role_code",role).eq("permission_code",permission);
 if(result.error && !(enabled && result.error.code==="23505")) throw new Error("تعذر تحديث الصلاحية"); revalidatePath("/admin/roles");
}
