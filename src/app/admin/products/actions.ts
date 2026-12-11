"use server";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth";
import { uploadPublicMedia, rollbackPublicMedia } from "@/lib/admin-media";
const str=(f:FormData,k:string,max=500)=>String(f.get(k)||"").trim().slice(0,max);
function parseJsonObject(raw:string,label:string){let value:unknown;try{value=JSON.parse(raw||"{}")}catch{throw new Error(`${label}: صيغة JSON غير صحيحة`)}if(!value||typeof value!=="object"||Array.isArray(value))throw new Error(`${label}: يجب أن يكون كائن JSON`);return value as Record<string,unknown>}
function parseFieldList(raw:string,label:string):Record<string,unknown>[]{
 let value:unknown;
 try{value=JSON.parse(raw||"[]")}catch{throw new Error(`${label}: صيغة JSON غير صحيحة`)}
 if(!Array.isArray(value)||value.length>50) throw new Error(`${label}: يجب أن يكون مصفوفة بحد أقصى 50 حقلًا`);
 for(const field of value){
  if(!field||typeof field!=="object"||Array.isArray(field))throw new Error(`${label}: تعريف حقل غير صالح`);
  const f=field as Record<string,unknown>;
  if(typeof f.key!=="string"||!/^[a-zA-Z0-9_.-]{1,64}$/.test(f.key))throw new Error(`${label}: مفتاح الحقل غير صالح`);
  if(f.type!==undefined&&!["text","number","email","tel","string","integer","boolean"].includes(String(f.type)))throw new Error(`${label}: نوع الحقل غير مدعوم`);
  if(f.pattern!==undefined&&typeof f.pattern==="string"){
   if(f.pattern.length>250)throw new Error(`${label}: نمط التحقق طويل جداً`);
   try{new RegExp(f.pattern)}catch{throw new Error(`${label}: نمط التحقق غير صالح`)}
  }
 }
 return value as Record<string,unknown>[];
}
export async function saveProduct(f:FormData){
 const {sb}=await requirePermission("products.manage"); const id=Number(f.get("id")||0); const category_id=Number(f.get("category_id")); const unit_price=Number(f.get("unit_price")); const min_qty=Number(f.get("min_qty")||1); const max_qty=Number(f.get("max_qty")||100000);
 if(!Number.isInteger(category_id)||category_id<1||!Number.isFinite(unit_price)||unit_price<=0||!Number.isInteger(min_qty)||min_qty<1||!Number.isInteger(max_qty)||max_qty<min_qty) throw new Error("تحقق من القسم والسعر والكميات");
 const providerIdRaw=str(f,"provider_id",20); const provider_id=providerIdRaw?Number(providerIdRaw):null;
 const delivery_type=str(f,"delivery_type",20)||"manual";
 const purchase_model=str(f,"purchase_model",40)||"manual_quantity_with_id";
 if(!["fixed_packages_with_id","instant_purchase","manual_quantity_with_id"].includes(purchase_model)) throw new Error("نموذج الشراء غير صالح");
 let variants:Record<string,unknown>[]=[];
 try { const parsed=JSON.parse(str(f,"variants_json",20000)||"[]"); if(!Array.isArray(parsed)||parsed.length>100) throw new Error(); variants=parsed; } catch { throw new Error("قائمة الباقات يجب أن تكون JSON Array صحيحة وبحد أقصى 100 باقة"); }
 for(const v of variants){ if(!v||typeof v!=="object"||typeof v.name_ar!=="string"||v.name_ar.trim().length<1||!Number.isFinite(Number(v.price))||Number(v.price)<=0||!Number.isFinite(Number(v.cost_price??0))||Number(v.cost_price??0)<0) throw new Error("تحقق من اسم وسعر وتكلفة كل باقة"); }
 if(purchase_model==="fixed_packages_with_id"&&variants.length===0) throw new Error("نموذج الباقات الثابتة يحتاج إضافة باقة واحدة على الأقل");
 if(!["manual","api","stock_codes","staff"].includes(delivery_type)) throw new Error("نوع التنفيذ غير صالح");
 const fulfillment=delivery_type==="api"?"api":"manual";
 if(delivery_type==="stock_codes"&&max_qty>100) throw new Error("حد الكمية لمنتجات الأكواد الرقمية هو 100 كود لكل طلب");
 const provider_sku=str(f,"provider_sku",160)||null; const provider_product_id_raw=str(f,"provider_product_id",20); const provider_product_id=provider_product_id_raw?Number(provider_product_id_raw):null;
 const provider_field_map=parseJsonObject(str(f,"provider_field_map",12000),"خريطة حقول API");
 const required_fields=parseFieldList(str(f,"required_fields",12000),"حقول شراء مطلوبة");
 const optional_fields=parseFieldList(str(f,"optional_fields",12000),"حقول شراء اختيارية");
 const requiredKeys=new Set(required_fields.map((field)=>String(field.key)));
 if(requiredKeys.size!==required_fields.length)throw new Error("حقول الشراء المطلوبة تحتوي مفاتيح مكررة");
 const optionalKeys=new Set(optional_fields.map((field)=>String(field.key)));
 if(optionalKeys.size!==optional_fields.length||optional_fields.some((field)=>requiredKeys.has(String(field.key))))throw new Error("حقول الشراء الاختيارية يجب ألا تكرر حقلاً مطلوباً");
 if(Object.entries(provider_field_map).some(([key,value])=>! /^[a-zA-Z0-9_.-]{1,80}$/.test(key)||typeof value!=="string"||! /^[a-zA-Z0-9_.-]{1,160}$/.test(value)||/(^|\.)(?:__proto__|constructor|prototype)(\.|$)/.test(value))) throw new Error("خريطة حقول API تحتوي أسماء أو مسارات غير صالحة");
 if(fulfillment==="api") { if(!provider_id) throw new Error("اختر مزود API للمنتج أو غيّر طريقة التنفيذ إلى يدوي"); if(!provider_sku && !provider_product_id) throw new Error("أدخل SKU المزود أو معرّف منتج المزود"); const {data:provider,error}=await sb.from("providers").select("id,active").eq("id",provider_id).single(); if(error||!provider||!provider.active) throw new Error("مزود API غير موجود أو غير مفعّل"); if(provider_product_id){const {data:pp,error:ppError}=await sb.from("provider_products").select("id,provider_id,active").eq("id",provider_product_id).single();if(ppError||!pp||pp.provider_id!==provider_id||!pp.active)throw new Error("منتج المزود المحدد غير مرتبط بالمزود المختار أو غير فعال");} }
 const imageFile=f.get("image");
 const uploadedImage=imageFile instanceof File && imageFile.size>0 ? await uploadPublicMedia(sb,imageFile,"products") : null;
 const row={category_id,purchase_model,name:str(f,"name",120),name_en:str(f,"name_en",120),short_description_ar:str(f,"short_description_ar",300),short_description_en:str(f,"short_description_en",300),description_ar:str(f,"description_ar",5000),description_en:str(f,"description_en",5000),image_url:uploadedImage?.publicUrl||str(f,"image_url",1000)||null,unit:str(f,"unit",40),unit_price,min_qty,max_qty,target_label:delivery_type==="stock_codes"?"كود رقمي":str(f,"target_label",40)||"ID",target_regex:delivery_type==="stock_codes"?"^digital_code$":str(f,"target_regex",200)||"^[0-9]{6,12}$",requirements_ar:str(f,"requirements_ar",1000),requirements_en:str(f,"requirements_en",1000),delivery_type,fulfillment:fulfillment,provider_id:fulfillment==="api"?provider_id:null,provider_sku:fulfillment==="api"?provider_sku:null,provider_product_id:fulfillment==="api"?provider_product_id:null,provider_field_map:fulfillment==="api"?provider_field_map:{},required_fields,optional_fields,active:f.get("active")==="on",is_featured:f.get("is_featured")==="on",sort:Number(f.get("sort")||0)};
 if(row.name.length<2) throw new Error("اسم المنتج مطلوب");
 const result=id?await sb.from("products").update(row).eq("id",id).select("id").single():await sb.from("products").insert(row).select("id").single();
 if(result.error) { await rollbackPublicMedia(sb,uploadedImage?.path||null); throw new Error(result.error.message); }
 const productId=Number(result.data.id);
 const variantIds=variants.filter(v=>v.id!==undefined&&v.id!==null&&v.id!=="").map(v=>Number(v.id));
 if(variantIds.some(v=>!Number.isSafeInteger(v)||v<1)||new Set(variantIds).size!==variantIds.length) throw new Error("معرّفات الباقات غير صالحة أو مكررة");
 if(variantIds.length){const {data:owned,error:ownedError}=await sb.from("product_variants").select("id").eq("product_id",productId).in("id",variantIds);if(ownedError||!owned||owned.length!==variantIds.length)throw new Error("إحدى الباقات المحددة لا تتبع هذا المنتج");}
 const {error:deactivateError}=await sb.from("product_variants").update({active:false}).eq("product_id",productId);
 if(deactivateError) throw new Error("تم حفظ المنتج لكن تعذر تحديث حالة الباقات");
 for(let index=0;index<variants.length;index++){
  const v=variants[index];
  const variantRow={product_id:productId,name_ar:String(v.name_ar).trim().slice(0,120),name_en:String(v.name_en||"").trim().slice(0,120),amount:Number(v.amount||0),price:Number(v.price),cost_price:Number(v.cost_price||0),provider_sku:typeof v.provider_sku==="string"?v.provider_sku.slice(0,160):null,provider_product_id:v.provider_product_id?Number(v.provider_product_id):null,sort:Number.isInteger(v.sort)?Number(v.sort):index,active:v.active!==false,updated_at:new Date().toISOString()};
  const variantId=Number(v.id||0);
  const saved=variantId?await sb.from("product_variants").update(variantRow).eq("product_id",productId).eq("id",variantId):await sb.from("product_variants").insert(variantRow);
  if(saved.error) throw new Error("تم حفظ المنتج لكن تعذر حفظ إحدى الباقات: "+saved.error.message);
 }
 revalidatePath("/admin/products");revalidatePath("/products");revalidatePath("/");
}
export async function archiveProduct(f:FormData){const {sb}=await requirePermission("products.manage");const id=Number(f.get("id"));if(!Number.isInteger(id)||id<1)throw new Error("معرّف غير صالح");const {error}=await sb.from("products").update({active:false,is_archived:true}).eq("id",id);if(error)throw new Error(error.message);revalidatePath("/admin/products");revalidatePath("/products");}

/** Upload a validated catalog image to the public product-images bucket and bind it to a product. */
export async function uploadProductImage(formData:FormData){
 const {sb}=await requirePermission("products.manage");
 const id=Number(formData.get("id")); const file=formData.get("image");
 if(!Number.isSafeInteger(id)||id<1) throw new Error("معرّف المنتج غير صالح");
 if(!(file instanceof File)||file.size<1||file.size>5*1024*1024) throw new Error("حجم الصورة يجب ألا يتجاوز 5 ميغابايت");
 const mimeExt:Record<string,string>={"image/jpeg":"jpg","image/png":"png","image/webp":"webp"}; const ext=mimeExt[file.type];
 if(!ext) throw new Error("الصيغ المدعومة JPG وPNG وWEBP فقط");
 const head=new Uint8Array(await file.slice(0,16).arrayBuffer());
 const isJpeg=head[0]===0xff&&head[1]===0xd8&&head[2]===0xff;
 const isPng=head.length>=8&&head[0]===0x89&&head[1]===0x50&&head[2]===0x4e&&head[3]===0x47;
 const isWebp=head.length>=12&&String.fromCharCode(...head.slice(0,4))==="RIFF"&&String.fromCharCode(...head.slice(8,12))==="WEBP";
 if(!(isJpeg||isPng||isWebp)) throw new Error("محتوى الملف لا يطابق صيغة الصورة المسموحة");
 const {data:product,error:productError}=await sb.from("products").select("id").eq("id",id).single();
 if(productError||!product) throw new Error("المنتج غير موجود");
 const path=`catalog/${id}-${randomUUID()}.${ext}`;
 const {error:uploadError}=await sb.storage.from("product-images").upload(path,file,{contentType:file.type,upsert:false,cacheControl:"3600"});
 if(uploadError) throw new Error("تعذر رفع الصورة؛ تحقق من تطبيق Migration 012 وسياسات Storage");
 const {data:{publicUrl}}=sb.storage.from("product-images").getPublicUrl(path);
 const {error:updateError}=await sb.from("products").update({image_url:publicUrl}).eq("id",id);
 if(updateError){await sb.storage.from("product-images").remove([path]);throw new Error("تم رفع الصورة لكن تعذر ربطها بالمنتج");}
 revalidatePath("/admin/products");revalidatePath("/products");revalidatePath(`/products/${id}`);revalidatePath("/");
}
