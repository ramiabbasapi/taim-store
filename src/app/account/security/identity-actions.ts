"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase/admin";

const pathPattern=(userId:string,label:string)=>new RegExp("^"+userId.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")+"/[0-9a-f-]{36}/"+label+"\\.(jpg|png|webp)$");

export async function cleanupIdentityUploads(paths:string[]) {
 const {user}=await requireUser();
 const safe=paths.filter(path=>typeof path==="string"&&(["front","back","selfie"].some(label=>pathPattern(user.id,label).test(path))));
 if(!safe.length)return;
 const admin=supabaseAdmin();
 const {data:requests,error:lookupError}=await admin.from("identity_verifications")
  .select("front_path,back_path,selfie_path").eq("user_id",user.id);
 if(lookupError)return;
 const referenced=new Set((requests||[]).flatMap(row=>[row.front_path,row.back_path,row.selfie_path]));
 const removable=safe.filter(path=>!referenced.has(path));
 if(removable.length) {
  const {error}=await admin.storage.from("identity-documents").remove(removable);
  if(error) console.error("Identity upload cleanup failed",error.message);
 }
}

export async function submitIdentityVerification(formData:FormData) {
 const {sb,user}=await requireUser();
 const documentType=String(formData.get("document_type")||"");
 const nationalId=String(formData.get("national_id")||"").trim();
 const fullName=String(formData.get("full_name")||"").trim();
 const additional=String(formData.get("additional_info")||"").trim();
 const front=String(formData.get("front_path")||"");
 const back=String(formData.get("back_path")||"");
 const selfie=String(formData.get("selfie_path")||"");
 const paths=[front,back,selfie];
 if(!["national_id","syrian_id","passport","driving_license","other"].includes(documentType)||nationalId.length<3||nationalId.length>80||fullName.length<2||fullName.length>160||additional.length>1000
   ||!pathPattern(user.id,"front").test(front)||!pathPattern(user.id,"back").test(back)||!pathPattern(user.id,"selfie").test(selfie)) {
  await cleanupIdentityUploads(paths);
  redirect("/account/security?identity=invalid");
 }
 const {data:proofFiles,error:proofError}=await sb.storage.from("identity-documents").createSignedUrls(paths,60);
 if(proofError||proofFiles?.length!==3||proofFiles.some(file=>!file.signedUrl)){
  await cleanupIdentityUploads(paths);
  redirect("/account/security?identity=save");
 }
 const {error}=await sb.rpc("submit_identity_verification",{
  p_document_type:documentType,p_national_id:nationalId,p_full_name:fullName,p_additional_info:additional,
  p_front_path:front,p_back_path:back,p_selfie_path:selfie
 });
 if(error) {
  await cleanupIdentityUploads(paths);
  const code=error.message.includes("VERIFICATION_ALREADY_PENDING")?"pending":error.message.includes("ALREADY_VERIFIED")?"verified":"save";
  redirect("/account/security?identity="+code);
 }
 revalidatePath("/account/security");revalidatePath("/");
 redirect("/account/security?identity=submitted");
}
