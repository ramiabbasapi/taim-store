import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { Card, Empty } from "@/components/ui";
import { archiveProduct, saveProduct } from "./actions";
import PurchaseFieldsEditor from "./PurchaseFieldsEditor";
import BrandedImageForm from "@/components/admin/BrandedImageForm";

export const dynamic = "force-dynamic";

type ProductRow = {
  id: number;
  purchase_model: string;
  response_mode?: string;
  success_message_ar?: string;
  failure_message_ar?: string;
  product_variants?: {id:number;name_ar:string;name_en:string;amount:number|string;price:number|string;cost_price:number|string;provider_sku:string|null;provider_product_id:number|null;sort:number;active:boolean}[];
  name: string;
  name_en: string | null;
  category_id: number;
  unit_price: number | string;
  min_qty: number;
  max_qty: number;
  active: boolean;
  is_available: boolean;
  is_featured: boolean;
  image_url: string | null;
  short_description_ar: string | null;
  short_description_en: string | null;
  description_ar: string | null;
  description_en: string | null;
  unit: string | null;
  target_label: string;
  target_regex: string;
  requirements_ar: string | null;
  requirements_en: string | null;
  delivery_type: string;
  fulfillment: string;
  provider_id: number | null;
  provider_sku: string | null;
  provider_product_id: number | null;
  provider_field_map: Record<string, unknown> | null;
  required_fields: unknown;
  optional_fields: unknown;
  sort: number;
};

type CategoryRow = { id: number; title: string; parent_id: number | null };
type ProviderRow = {id:number;name:string;active:boolean};
type ProviderProductRow = {id:number;provider_id:number;external_name:string;external_sku:string;active:boolean};

export default async function AdminProducts({ searchParams }: { searchParams: Promise<{ edit?: string; new?: string }> }) {
  const { sb } = await requirePermission("products.manage");
  const params = await searchParams;
  const editId = Number(params.edit || 0);
  const createNew = params.new === "1";
  const [{ data: productData, error }, { data: categoryData, error: categoryError }, {data: providerData}, {data: providerProductData}] = await Promise.all([
    sb.from("products")
      .select("id,name,name_en,category_id,unit_price,min_qty,max_qty,active,is_available,is_featured,image_url,short_description_ar,short_description_en,description_ar,description_en,unit,target_label,target_regex,requirements_ar,requirements_en,delivery_type,fulfillment,sort,provider_id,provider_sku,provider_product_id,provider_field_map,required_fields,optional_fields,purchase_model,response_mode,success_message_ar,failure_message_ar,product_variants(id,name_ar,name_en,amount,price,cost_price,provider_sku,provider_product_id,sort,active)")
      .order("id", { ascending: false }).limit(100),
    sb.from("categories").select("id,title,title_en,parent_id").order("sort"),
    sb.from("providers").select("id,name,active").order("name"),
    createNew || editId ? sb.from("provider_products").select("id,provider_id,external_name,external_sku,active").order("external_name").limit(1000) : Promise.resolve({ data: [] }),
  ]);
  const products = productData as ProductRow[] | null;
  const categories = categoryData as CategoryRow[] | null;
  const providers = (providerData||[]) as ProviderRow[];
  const providerProducts = (providerProductData||[]) as ProviderProductRow[];

  const form = (product?: ProductRow) => {
    const deliveryType = product?.delivery_type === "stock_codes" ? "stock_codes" : product?.delivery_type === "api" || product?.fulfillment === "api" ? "api" : "manual";
    return (
      <BrandedImageForm action={saveProduct} titleField="name" className="grid gap-3 sm:grid-cols-2">
        {product && <input type="hidden" name="id" value={product.id} />}
        <label className="text-sm">الاسم العربي<input name="name" required defaultValue={product?.name || ""} className="field mt-1" /></label>
        <label className="text-sm">الاسم الإنجليزي<input name="name_en" defaultValue={product?.name_en || ""} className="field mt-1" /></label>
        <label className="text-sm">القسم
          <select name="category_id" required defaultValue={product?.category_id || ""} className="field mt-1">
            <option value="">اختر القسم</option>
            {categories?.map((category) => <option key={category.id} value={category.id}>{category.parent_id ? "— " : ""}{category.title}</option>)}
          </select>
        </label>
        <label className="text-sm">السعر USD<input name="unit_price" type="number" min="0.000001" step="0.000001" required defaultValue={product?.unit_price || ""} className="field mt-1" /></label>
        <label className="text-sm">الوحدة<input name="unit" defaultValue={product?.unit || ""} className="field mt-1" /></label>
        <label className="text-sm">صورة المنتج من المعرض<input type="hidden" name="image_url" value={product?.image_url || ""} /><input name="image" type="file" accept="image/jpeg,image/png,image/webp" className="field mt-1" /><span className="mt-1 block text-xs text-muted">اختيار صورة من الهاتف أو الكمبيوتر · JPG / PNG / WEBP · حتى 5 MB</span></label>
        <label className="text-sm">الحد الأدنى<input name="min_qty" type="number" min="1" defaultValue={product?.min_qty || 1} className="field mt-1" /></label>
        <label className="text-sm">الحد الأعلى<input name="max_qty" type="number" min="1" max={deliveryType === "stock_codes" ? 100 : undefined} defaultValue={product?.max_qty || (deliveryType === "stock_codes" ? 100 : 100000)} className="field mt-1" />
          <span className="mt-1 block text-xs text-muted">لمنتجات الأكواد الرقمية، اجعل الحد الأعلى 100 كود أو أقل.</span>
        </label>
        <label className="text-sm">بيان شراء المنتج (Player ID / رقم حساب / بيانات أخرى)<input name="target_label" defaultValue={product?.target_label || "بيانات الطلب"} className="field mt-1" /></label>
        <label className="text-sm">قالب التحقق من بيانات العميل<input name="target_regex" defaultValue={product?.target_regex || ".*"} className="field mt-1" /></label>
        <label className="text-sm">وصف مختصر عربي<input name="short_description_ar" defaultValue={product?.short_description_ar || ""} className="field mt-1" /></label>
        <label className="text-sm">Short description EN<input name="short_description_en" defaultValue={product?.short_description_en || ""} className="field mt-1" /></label>
        <label className="text-sm sm:col-span-2">الوصف العربي<textarea name="description_ar" rows={3} defaultValue={product?.description_ar || ""} className="field mt-1" /></label>
        <label className="text-sm sm:col-span-2">English description<textarea name="description_en" rows={3} defaultValue={product?.description_en || ""} className="field mt-1" /></label>
        <label className="text-sm">تعليمات الشراء بالعربية<input name="requirements_ar" defaultValue={product?.requirements_ar || ""} className="field mt-1" /></label>
        <label className="text-sm">Purchase instructions EN<input name="requirements_en" defaultValue={product?.requirements_en || ""} className="field mt-1" /></label>
        <label className="text-sm">نموذج الشراء<select name="purchase_model" defaultValue={product?.purchase_model || "manual_quantity_with_id"} className="field mt-1"><option value="fixed_packages_with_id">باقات ثابتة + Player ID</option><option value="instant_purchase">شراء فوري — بطاقة/فئة وكمية</option><option value="manual_quantity_with_id">كمية يدوية + ID</option><option value="custom_fields">بيانات مخصصة (خدمة / أداة سوفت وير)</option></select><span className="mt-1 block text-xs text-muted">البيانات المخصصة تعرض الحقول التي تضيفها أدناه فقط، دون كمية أو Player ID.</span></label>
        <label className="text-sm">طريقة التنفيذ
          <select name="fulfillment_mode" defaultValue={deliveryType} className="field mt-1">
            <option value="manual">تنفيذ يدوي</option><option value="api">تنفيذ آلي عبر مزود API</option><option value="stock_codes">تنفيذ آلي من مخزون الأكواد</option>
          </select><span className="mt-1 block text-xs text-muted">اختر الطريقة لهذا المنتج فقط. تنفيذ API يحتاج مزوداً وخدمة خارجية مفعّلين.</span>
        </label>
        <label className="text-sm">مزود API<select name="provider_id" defaultValue={product?.provider_id || ""} className="field mt-1"><option value="">اختر المزود عند استخدام API</option>{providers.map(p=><option key={p.id} value={p.id} disabled={!p.active}>{p.name}{p.active?"":" · معطّل"}</option>)}</select></label>
        <label className="text-sm">الخدمة الخارجية<select name="provider_product_id" defaultValue={product?.provider_product_id || ""} className="field mt-1"><option value="">اختر خدمة المزود</option>{providerProducts.map(p=><option key={p.id} value={p.id} disabled={!p.active}>{p.external_name||p.external_sku} · {providers.find(x=>x.id===p.provider_id)?.name||"مزود غير معروف"}{p.active?"":" · معطّلة"}</option>)}</select></label>
        <label className="text-sm sm:col-span-2">تحويل حقول الطلب إلى حقول المزود (JSON)<textarea name="provider_field_map" rows={3} defaultValue={JSON.stringify(product?.provider_field_map||{},null,2)} className="field mt-1 font-mono text-xs" dir="ltr"/></label>
        <label className="text-sm">طريقة إرسال نتيجة الطلب<select name="response_mode" defaultValue={product?.response_mode||"manual"} className="field mt-1"><option value="manual">رسالة أكتبها عند كل طلب</option><option value="automatic">رسالة تلقائية محددة مسبقاً</option></select></label>
        <label className="text-sm">رسالة النجاح التلقائية<textarea name="success_message_ar" rows={2} maxLength={2000} defaultValue={product?.success_message_ar||"تم تنفيذ طلبك بنجاح. شكراً لثقتك بـ TAIM STORE."} className="field mt-1"/></label>
        <label className="text-sm">رسالة الرفض التلقائية<textarea name="failure_message_ar" rows={2} maxLength={2000} defaultValue={product?.failure_message_ar||"نعتذر، تعذّر تنفيذ طلبك. تمت مراجعة النتيجة من فريق الدعم."} className="field mt-1"/></label>
        <div className="sm:col-span-2">
          <PurchaseFieldsEditor requiredFields={Array.isArray(product?.required_fields) ? product.required_fields as Record<string, unknown>[] : []} optionalFields={Array.isArray(product?.optional_fields) ? product.optional_fields as Record<string, unknown>[] : []} />
        </div>
        <label className="text-sm sm:col-span-2">الباقات / الفئات بصيغة JSON<textarea name="variants_json" rows={6} defaultValue={JSON.stringify((product?.product_variants||[]).filter(v=>v.active).map(v=>({...v,price:Number(v.price),cost_price:Number(v.cost_price),amount:Number(v.amount)})),null,2)} className="field mt-1 font-mono text-xs" dir="ltr" placeholder={'[{"name_ar":"60 UC","price":1.5,"cost_price":1.2,"amount":60}]'}/><span className="mt-1 block text-xs text-muted">أضف الباقات أو الفئات مع السعر والتكلفة والكمية. الباقات المحذوفة تُعطّل ولا تُحذف من سجل قاعدة البيانات.</span></label>
        <label className="text-sm">الترتيب<input name="sort" type="number" defaultValue={product?.sort || 0} className="field mt-1" /></label>
        <div className="flex flex-wrap items-center gap-4 text-sm">
          <label><input type="checkbox" name="active" defaultChecked={product ? product.active : true} /> ظاهر في المتجر</label>
          <label><input type="checkbox" name="is_available" defaultChecked={product ? product.is_available : true} /> متوفر للشراء</label>
          <label><input type="checkbox" name="is_featured" defaultChecked={product?.is_featured || false} /> مميز</label>
        </div>
        <button className="rounded-xl bg-acc px-4 py-3 font-bold text-white sm:col-span-2">{product ? "حفظ التعديلات" : "إضافة المنتج"}</button>
      </BrandedImageForm>
    );
  };

  return (
    <main className="space-y-5 py-6" dir="rtl">
      <header>
        <p className="text-sm text-acc">TAIM STORE / ADMIN</p>
        <h1 className="text-3xl font-bold">إدارة المنتجات</h1>
        <p className="mt-1 text-sm text-muted">إضافة وتعديل المنتجات وتحديد التنفيذ اليدوي أو التسليم الآلي من المخزون.</p>
      </header>
      {categoryError && <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">تعذر تحميل الأقسام: {categoryError.message}</div>}
      <Card><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-bold">إضافة منتج جديد</h2>{createNew ? <Link href="/admin/products" prefetch={false} className="rounded-lg border border-line px-3 py-2 text-sm">إغلاق</Link> : <Link href="/admin/products?new=1" prefetch={false} className="rounded-lg bg-acc px-4 py-2 text-sm font-bold text-white">فتح نموذج الإضافة</Link>}</div>{createNew && <div className="mt-4">{form()}</div>}</Card>
      {error ? <Empty title="تعذر تحميل المنتجات" hint={error.message} /> : products?.map((product) => (
        <Card key={product.id} className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div><b>#{product.id} · {product.name}</b><p className="text-xs text-muted">{product.name_en} · ${Number(product.unit_price).toFixed(3)} · {product.active ? "ظاهر" : "معطل"} · {product.is_available ? "متوفر" : "غير متوفر"}</p></div>
            <form action={archiveProduct}><input type="hidden" name="id" value={product.id} /><button className="rounded-lg border border-line px-3 py-2 text-xs">أرشفة</button></form>
          </div>
          {product.id === editId ? <details id={`product-${product.id}`} open><summary className="cursor-pointer text-sm font-semibold text-acc">تعديل المنتج</summary><div className="pt-4">{form(product)}</div></details> : <div id={`product-${product.id}`} className="border-t border-line pt-3"><Link href={`/admin/products?edit=${product.id}#product-${product.id}`} prefetch={false} className="inline-flex rounded-lg border border-acc px-3 py-2 text-sm font-semibold text-acc">فتح نموذج التعديل</Link></div>}
        </Card>
      ))}
    </main>
  );
}
