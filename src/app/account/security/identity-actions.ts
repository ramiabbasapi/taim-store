"use server";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";\nimport { supabaseAdmin } from "@/lib/supabase/admin";

const allowed=new Map([["image/jpeg","jpg"],["image/png","png"],["image/webp","webp"]]);
async function validImage(file:File){
 if(file.size<1||file.size>5*1024*1024)return false;
 const bytes=new Uint8Array(await file.slice(0,12).arrayBuffer());
 const starts=(...xs:number[])=>xs.every((x,i)=>bytes[i]===x);
 if(file.type==="image/jpeg")return starts(0xff,0xd8,0xff);
 if(file.type==="image/png")return starts(0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a);
 if(file.type==="image/webp")return starts(0x52,0x49,0x46,0x46)&&bytes[8]===0x57&&bytes[9]===0x45&&bytes[10]===0x42&&bytes[11]===0x50;
 return false;
}
export async function submitIdentityVerification(formData:FormData){
 const {sb,user}=await requireUser();
 const documentType=String(formData.get("document_type")||"");
 const nationalId=String(formData.get("national_id")||"").trim();
 const fullName=String(formData.get("full_name")||"").trim();
 const additional=String(formData.get("additional_info")||"").trim();
 if(!["national_id","syrian_id","passport","driving_license","other"].includes(documentType)||nationalId.length<3||nationalId.length>80||fullName.length<2||fullName.length>160||additional.length>1000)redirect("/account/security?identity=invalid");
 const inputs=[["front",formData.get("front")],["back",formData.get("back")],["selfie",formData.get("selfie")]] as const;
 const uploaded:string[]=[]; const folder=randomUUID();
 try{
  for(const [label,value] of inputs){
   if(!(value instanceof File)||!await validImage(value))throw new Error("INVALID_IMAGE");
   const ext=allowed.get(value.type);if(!ext)throw new Error("INVALID_IMAGE");
   const path=`${user.id}/${folder}/${label}.${ext}`;
   const {error}=await sb.storage.from("identity-documents").upload(path,value,{contentType:value.type,upsert:false,cacheControl:"3600"});
   if(error)throw new Error("UPLOAD_FAILED");uploaded.push(path);
  }
  const [front,back,selfie]=uploaded;
  const {error}=await sb.rpc("submit_identity_verification",{p_document_type:documentType,p_national_id:nationalId,p_full_name:fullName,p_additional_info:additional,p_front_path:front,p_back_path:back,p_selfie_path:selfie});
  if(error)throw new Error(error.message);
 }catch(error){
  if(uploaded.length)await supabaseAdmin().storage.from("identity-documents").remove(uploaded);
  const message=error instanceof Error?error.message:"";
  const code=message.includes("VERIFICATION_ALREADY_PENDING")?"pending":message.includes("ALREADY_VERIFIED")?"verified":message.includes("INVALID_IMAGE")?"image":message.includes("UPLOAD_FAILED")?"upload":"save";
  redirect("/account/security?identity="+code);
 }
 revalidatePath("/account/security");revalidatePath("/");
 redirect("/account/security?identity=submitted");
}
