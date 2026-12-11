import { requirePermission } from "@/lib/auth";
import { Card, Empty } from "@/components/ui";
import { archiveProduct, saveProduct } from "./actions";

export const dynamic = "force-dynamic";

type ProductRow = {
  id: number;
  purchase_model: string;
  product_variants?: {id:number;name_ar:string;name_en:string;amount:number|string;price:number|string;cost_price:number|string;provider_sku:string|null;provider_product_id:number|null;sort:number;active:boolean}[];
  name: string;
  name_en: string | null;
  category_id: number;
  unit_price: number | string;
  min_qty: number;
  max_qty: number;
  active: boolean;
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
type ProviderRow = { id: number; name: string; code: string; active: boolean; mode: string };

export default async function AdminProducts() {
  const { sb } = await requirePermission("products.manage");
  const [{ data: productData, error }, { data: categoryData, error: categoryError }, { data: providerData, error: providerError }] = await Promise.all([
    sb.from("products")
      .select("id,name,name_en,category_id,unit_price,min_qty,max_qty,active,is_featured,image_url,short_description_ar,short_description_en,description_ar,description_en,unit,target_label,target_regex,requirements_ar,requirements_en,delivery_type,fulfillment,sort,provider_id,provider_sku,provider_product_id,provider_field_map,required_fields,optional_fields,purchase_model,product_variants(id,name_ar,name_en,amount,price,cost_price,provider_sku,provider_product_id,sort,active)")
      .order("id", { ascending: false }).limit(100),
    sb.from("categories").select("id,title,title_en,parent_id").order("sort"),
    sb.from("providers").select("id,name,code,active,mode").order("name"),
  ]);
  const products = productData as ProductRow[] | null;
  const categories = categoryData as CategoryRow[] | null;
  const providers = providerData as ProviderRow[] | null;

  const form = (product?: ProductRow) => {
    const deliveryType = product?.delivery_type === "manual" && product.fulfillment === "api"
      ? "api"
      : product?.delivery_type || "manual";
    return (
      <form action={saveProduct} className="grid gap-3 sm:grid-cols-2">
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
        <label className="text-sm">بيان شراء المنتج (Player ID / رقم حساب / بيانات أخرى)<input name="target_label" defaultValue={product?.target_label || "Player ID"} className="field mt-1" /></label>
        <label className="text-sm">قالب التحقق من بيانات العميل<input name="target_regex" defaultValue={product?.target_regex || "^[0-9]{6,12}$"} className="field mt-1" /></label>
        <label className="text-sm">وصف مختصر عربي<input name="short_description_ar" defaultValue={product?.short_description_ar || ""} className="field mt-1" /></label>
        <label className="text-sm">Short description EN<input name="short_description_en" defaultValue={product?.short_description_en || ""} className="field mt-1" /></label>
        <label className="text-sm sm:col-span-2">الوصف العربي<textarea name="description_ar" rows={3} defaultValue={product?.description_ar || ""} className="field mt-1" /></label>
        <label className="text-sm sm:col-span-2">English description<textarea name="description_en" rows={3} defaultValue={product?.description_en || ""} className="field mt-1" /></label>
        <label className="text-sm">تعليمات الشراء بالعربية<input name="requirements_ar" defaultValue={product?.requirements_ar || ""} className="field mt-1" /></label>
        <label className="text-sm">Purchase instructions EN<input name="requirements_en" defaultValue={product?.requirements_en || ""} className="field mt-1" /></label>
        <label className="text-sm">نموذج الشراء<select name="purchase_model" defaultValue={product?.purchase_model || "manual_quantity_with_id"} className="field mt-1"><option value="fixed_packages_with_id">باقات ثابتة + Player ID</option><option value="instant_purchase">شراء فوري — بطاقة/فئة وكمية</option><option value="manual_quantity_with_id">كمية يدوية + ID</option></select></label>
        <label className="text-sm">نموذج البيع والتنفيذ
          <select name="delivery_type" defaultValue={deliveryType} className="field mt-1">
            <option value="manual">خدمة رقمية — تنفيذ يدوي</option><option value="api">شحن حساب — مزود API</option>
            <option value="stock_codes">بطاقة/كود رقمي — تسليم المخزون</option><option value="staff">خدمة مخصصة — موظف</option>
          </select>
        </label>
        <label className="text-sm">مزود API
          <select name="provider_id" defaultValue={product?.provider_id || ""} className="field mt-1">
            <option value="">بدون مزود — تنفيذ يدوي</option>
            {providers?.map((provider) => <option key={provider.id} value={provider.id}>{provider.name} ({provider.code}) · {provider.mode}{!provider.active ? " · معطّل" : ""}</option>)}
          </select>
        </label>
        <label className="text-sm">كود المنتج لدى المزود<input name="provider_sku" defaultValue={product?.provider_sku || ""} className="field mt-1" placeholder="SKU / service_id" /></label>
        <label className="text-sm">معرّف منتج المزود (اختياري)<input name="provider_product_id" type="number" min="1" defaultValue={product?.provider_product_id || ""} className="field mt-1" /></label>
        <label className="text-sm sm:col-span-2">خريطة حقول API بصيغة JSON
          <textarea name="provider_field_map" rows={4} defaultValue={JSON.stringify(product?.provider_field_map || {}, null, 2)} className="field mt-1 font-mono text-xs" dir="ltr" placeholder={'{\n  "player_id": "order.target",\n  "service": "product.sku",\n  "quantity": "order.qty"\n}'} />
          <span className="mt-1 block text-xs text-muted">مفاتيح JSON هي أسماء الحقول التي يتوقعها المزود، والقيم مسارات البيانات داخل order / product / provider_product.</span>
        </label>
        <label className="text-sm sm:col-span-2">حقول الشراء المطلوبة بصيغة JSON
          <textarea name="required_fields" rows={6} defaultValue={JSON.stringify(product?.required_fields || [{ key:"target",label_ar:"المعرّف أو رقم الحساب",label_en:"Account ID",type:"text",required:true,min_length:6,max_length:64 }], null, 2)} className="field mt-1 font-mono text-xs" dir="ltr" />
          <span className="mt-1 block text-xs text-muted">كل حقل يحتاج key وlabel_ar وlabel_en ونوع text أو number أو email أو tel. تدعم حقول pattern وmin_length وmax_length وplaceholder_ar وhelp_ar.</span>
        </label>
        <label className="text-sm sm:col-span-2">الباقات / الفئات بصيغة JSON<textarea name="variants_json" rows={6} defaultValue={JSON.stringify((product?.product_variants||[]).filter(v=>v.active).map(v=>({...v,price:Number(v.price),cost_price:Number(v.cost_price),amount:Number(v.amount)})),null,2)} className="field mt-1 font-mono text-xs" dir="ltr" placeholder={'[{"name_ar":"60 UC","price":1.5,"cost_price":1.2,"amount":60}]'}/><span className="mt-1 block text-xs text-muted">أضف الباقات أو الفئات مع السعر والتكلفة والكمية. الباقات المحذوفة تُعطّل ولا تُحذف من سجل قاعدة البيانات.</span></label>
        <label className="text-sm sm:col-span-2">حقول الشراء الاختيارية بصيغة JSON
          <textarea name="optional_fields" rows={5} defaultValue={JSON.stringify(product?.optional_fields || [], null, 2)} className="field mt-1 font-mono text-xs" dir="ltr" />
        </label>
        <label className="text-sm">الترتيب<input name="sort" type="number" defaultValue={product?.sort || 0} className="field mt-1" /></label>
        <div className="flex flex-wrap items-center gap-4 text-sm">
          <label><input type="checkbox" name="active" defaultChecked={product ? product.active : true} /> متاح</label>
          <label><input type="checkbox" name="is_featured" defaultChecked={product?.is_featured || false} /> مميز</label>
        </div>
        <button className="rounded-xl bg-acc px-4 py-3 font-bold text-white sm:col-span-2">{product ? "حفظ التعديلات" : "إضافة المنتج"}</button>
      </form>
    );
  };

  return (
    <main className="space-y-5 py-6" dir="rtl">
      <header>
        <p className="text-sm text-acc">TAIM STORE / ADMIN</p>
        <h1 className="text-3xl font-bold">إدارة المنتجات</h1>
        <p className="mt-1 text-sm text-muted">إضافة وتعديل المنتجات وربط كل منتج بمزود مستقل أو تركه للتنفيذ اليدوي.</p>
      </header>
      {(categoryError || providerError) && <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">تعذر تحميل بيانات الأقسام أو المزودين: {[categoryError?.message, providerError?.message].filter(Boolean).join(" · ")}</div>}
      <Card><h2 className="mb-3 text-xl font-bold">منتج جديد</h2>{form()}</Card>
      {error ? <Empty title="تعذر تحميل المنتجات" hint={error.message} /> : products?.map((product) => (
        <Card key={product.id} className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div><b>#{product.id} · {product.name}</b><p className="text-xs text-muted">{product.name_en} · ${Number(product.unit_price).toFixed(3)} · {product.active ? "متاح" : "معطل"}</p></div>
            <form action={archiveProduct}><input type="hidden" name="id" value={product.id} /><button className="rounded-lg border border-line px-3 py-2 text-xs">أرشفة</button></form>
          </div>
          <form action={uploadProductImage} encType="multipart/form-data" className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
            <input type="hidden" name="id" value={product.id} /><input type="file" name="image" accept="image/jpeg,image/png,image/webp" required className="field min-w-0 flex-1" />
            <button className="rounded-lg bg-acc px-4 py-2 text-sm font-bold text-white">رفع صورة المنتج</button>
            <span className="w-full text-xs text-muted">JPG / PNG / WEBP · حتى 5 MB · {product.image_url ? "توجد صورة مرتبطة حالياً" : "لا توجد صورة"}</span>
          </form>
          <details><summary className="cursor-pointer text-sm font-semibold text-acc">تعديل المنتج</summary><div className="pt-4">{form(product)}</div></details>
        </Card>
      ))}
    </main>
  );
}
