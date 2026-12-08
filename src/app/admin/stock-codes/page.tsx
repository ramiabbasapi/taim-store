import { requirePermission } from "@/lib/auth";
import { Card, Empty } from "@/components/ui";
import { addDigitalCodes } from "./actions";

export const dynamic = "force-dynamic";

type ProductRow = { id: number; name: string };
type VariantRow = { id: number; product_id: number; name_ar: string };
type InventoryRow = {
  product_id: number;
  product_name: string;
  variant_id: number | null;
  variant_name: string;
  available_count: number;
  sold_count: number;
};

export default async function AdminStockCodes() {
  const { sb } = await requirePermission("products.manage");
  const [{ data: productData, error: productsError }, { data: inventoryData, error: inventoryError }] = await Promise.all([
    sb.from("products").select("id,name").eq("delivery_type", "stock_codes").order("name"),
    sb.rpc("admin_stock_code_inventory"),
  ]);
  const products = productData as ProductRow[] | null;
  const inventory = inventoryData as InventoryRow[] | null;
  const productIds = (products ?? []).map((product) => product.id);
  const { data: variantData, error: variantsError } = productIds.length
    ? await sb.from("product_variants").select("id,product_id,name_ar").in("product_id", productIds).order("sort")
    : { data: [], error: null };
  const variants = variantData as VariantRow[] | null;
  const options = (products ?? []).flatMap((product) => {
    const productVariants = (variants ?? []).filter((variant) => variant.product_id === product.id);
    return productVariants.length
      ? productVariants.map((variant) => ({ value: `${product.id}:${variant.id}`, label: `${product.name} · ${variant.name_ar}` }))
      : [{ value: `${product.id}:0`, label: `${product.name} · المنتج الأساسي` }];
  });

  return (
    <main className="space-y-5 py-6" dir="rtl">
      <header>
        <p className="text-sm text-acc">TAIM STORE / ADMIN</p>
        <h1 className="text-3xl font-bold">مخزون الأكواد الرقمية</h1>
        <p className="mt-1 text-sm text-muted">تُسلّم الأكواد المتاحة تلقائياً مع الطلب. لا تُعرض الأكواد المحفوظة في هذه الصفحة.</p>
      </header>

      <Card>
        <h2 className="mb-3 text-xl font-bold">إضافة دفعة أكواد</h2>
        {!options.length ? <Empty title="لا توجد منتجات أكواد رقمية" hint="حوّل نوع تنفيذ المنتج إلى أكواد رقمية أولاً." /> : (
          <form action={addDigitalCodes} className="grid gap-3">
            <label className="text-sm">المنتج / الباقة
              <select name="stock_option" required className="field mt-1">
                <option value="">اختر منتجاً أو باقة</option>
                {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </label>
            <label className="text-sm">كود واحد في كل سطر<textarea name="codes" required rows={8} maxLength={260000} className="field mt-1 font-mono text-sm" dir="ltr" autoComplete="off" /></label>
            <p className="text-xs text-muted">حتى 500 كود في الدفعة. الأكواد مخصصة للإدارة ولا يمكن للعملاء قراءتها قبل بيعها.</p>
            <button className="rounded-xl bg-acc px-4 py-3 font-bold text-white">حفظ الأكواد</button>
          </form>
        )}
      </Card>

      {productsError || inventoryError || variantsError ? (
        <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">
          تعذر تحميل المخزون: {[productsError?.message, inventoryError?.message, variantsError?.message].filter(Boolean).join(" · ")}
          {" "}تحقق من تطبيق migration 020 وصلاحية products.manage.
        </div>
      ) : !inventory?.length ? <Empty title="لا توجد أكواد مسجلة بعد" /> : (
        <section className="grid gap-3 sm:grid-cols-2">
          {inventory.map((row) => (
            <Card key={`${row.product_id}:${row.variant_id ?? "base"}`}>
              <h2 className="font-bold">{row.product_name} · {row.variant_name}</h2>
              <div className="mt-3 flex justify-between gap-3 text-sm">
                <span>متاحة: <b>{row.available_count}</b></span>
                <span>مباعة: <b>{row.sold_count}</b></span>
              </div>
            </Card>
          ))}
        </section>
      )}
    </main>
  );
}
