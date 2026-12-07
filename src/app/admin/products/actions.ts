"use server";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth";
const str=(f:FormData,k:string,max=500)=>String(f.get(k)||"").trim().slice(0,max);
export async function saveProduct(f:FormData){
 const {sb}=await requirePermission("products.manage"); const id=Number(f.get("id")||0); const category_id=Number(f.get("category_id")); const unit_price=Number(f.get("unit_price")); const min_qty=Number(f.get("min_qty")||1); const max_qty=Number(f.get("max_qty")||100000);
 if(!Number.isInteger(category_id)||category_id<1||!Number.isFinite(unit_price)||unit_price<=0||!Number.isInteger(min_qty)||min_qty<1||!Number.isInteger(max_qty)||max_qty<min_qty) throw new Error("تحقق من القسم والسعر والكميات");
 const row={category_id,name:str(f,"name",120),name_en:str(f,"name_en",120),short_description_ar:str(f,"short_description_ar",300),short_description_en:str(f,"short_description_en",300),description_ar:str(f,"description_ar",5000),description_en:str(f,"description_en",5000),image_url:str(f,"image_url",1000)||null,unit:str(f,"unit",40),unit_price,min_qty,max_qty,target_label:str(f,"target_label",40)||"ID",target_regex:str(f,"target_regex",200)||"^[0-9]{6,12}$",requirements_ar:str(f,"requirements_ar",1000),requirements_en:str(f,"requirements_en",1000),delivery_type:str(f,"delivery_type",20),fulfillment:str(f,"fulfillment",20)==="api"?"api":"manual",active:f.get("active")==="on",is_featured:f.get("is_featured")==="on",sort:Number(f.get("sort")||0)};
 if(row.name.length<2) throw new Error("اسم المنتج مطلوب");
 const result=id?await sb.from("products").update(row).eq("id",id):await sb.from("products").insert(row);
 if(result.error) throw new Error(result.error.message); revalidatePath("/admin/products");revalidatePath("/products");revalidatePath("/");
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
