"use server";
import {revalidatePath} from "next/cache";import {requirePermission} from "@/lib/auth";import {uploadPublicMedia,rollbackPublicMedia} from "@/lib/admin-media";
const allowed=new Set(["catalog_source","store_name","store_name_en","announcement","hero_title_ar","hero_subtitle_ar","home_categories_title","home_featured_title","home_latest_title","home_features_title","feature_wallet_icon","feature_wallet_title","feature_wallet_text","feature_orders_icon","feature_orders_title","feature_orders_text","feature_payment_icon","feature_payment_title","feature_payment_text","store_description_ar","store_description_en","logo_url","favicon_url","primary_color","accent_color","default_theme","registration_open","maintenance","maintenance_message_ar","maintenance_message_en","announcement_active","seo_title","seo_description","whatsapp","telegram","facebook","contact_email","about_text","terms_text","popup_notice","support_hours","footer_text_ar","footer_text_en"]);
export async function saveSettings(formData:FormData){
 const {sb}=await requirePermission("settings.manage");
 const entries:Array<{key:string;value:string}>=[];
 for(const [key,value] of formData.entries()){
  if(!allowed.has(key))continue;
  const v=String(value).trim();
  if(key==="catalog_source"&&!["taim","alzaeem"].includes(v))throw new Error("مصدر الكتالوج غير صالح");
  if(key.endsWith("_url")||["whatsapp","telegram","facebook"].includes(key)){
   if(v&&!/^https:\/\//i.test(v))throw new Error("يجب أن يبدأ رابط الصورة أو التواصل بـ HTTPS");
  }
  if(["primary_color","accent_color"].includes(key)&&v&&!/^#[0-9a-f]{6}$/i.test(v))throw new Error("اللون يجب أن يكون بصيغة HEX مثل #8b7cff");
  entries.push({key,value:v.slice(0,4000)});
 }
 const uploadedPaths:string[]=[];
 try{
  for(const [field,key] of [["logo_file","logo_url"],["favicon_file","favicon_url"]] as const){
   const file=formData.get(field);
   if(file instanceof File&&file.size>0){
    const uploaded=await uploadPublicMedia(sb,file,"brand");
    uploadedPaths.push(uploaded.path);
    entries.push({key,value:uploaded.publicUrl});
   }
  }
  if(entries.length){
   const {error}=await sb.from("settings").upsert(entries,{onConflict:"key"});
   if(error)throw new Error("تعذر حفظ إعدادات المتجر");
  }
 }catch(error){
  await Promise.all(uploadedPaths.map(path=>rollbackPublicMedia(sb,path)));
  throw error;
 }
 revalidatePath("/admin/settings");
 revalidatePath("/");
 revalidatePath("/products");
 revalidatePath("/products/[id]","page");
}
