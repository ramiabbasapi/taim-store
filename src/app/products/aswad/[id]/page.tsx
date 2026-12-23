import { notFound } from "next/navigation";
import { PageHead } from "@/components/shop/PageHead";
import { AswadImage } from "@/components/aswad/AswadStorefront";
import { getAswadProduct, getStorefrontSource } from "@/lib/aswad";
import { getT } from "@/lib/i18n-server";

export const dynamic = "force-dynamic";

export default async function AswadProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if ((await getStorefrontSource()) !== "aswad" || !/^[1-9][0-9]{0,14}$/.test(id)) notFound();
  const product = await getAswadProduct(id);
  if (!product) notFound();
  const { t } = await getT();
  return (
    <div>
      <PageHead title={product.name} icon="grid" back={product.categoryId ? `/products?cat=${product.categoryId}` : "/products"} />
      <div className="product-hero">
        <span className="app-ic" style={{ background: "linear-gradient(135deg, #6d3df0, #22d3ee)" }}><AswadImage image={product.image} name={product.name} /></span>
        <div>
          <h2>{product.name}</h2>
          {product.price !== null && <div className="price" dir="ltr">${product.price}</div>}
          <p>{product.available ? t("متاح لدى المزود") : t("هذا المنتج غير متوفر حالياً.")}</p>
        </div>
      </div>
      <section className="mt-5 rounded-2xl border border-line bg-panel p-4 space-y-3">
        <h3 className="font-bold">{t("تفاصيل وطريقة الشراء")}</h3>
        <div className="grid gap-2 text-sm sm:grid-cols-2">
          <p>{t("معرّف المنتج لدى المزود")}: <b dir="ltr">{product.id}</b></p>
          <p>{t("نوع المنتج")}: <b>{product.productType === "amount" ? t("حسب الكمية") : product.productType === "package" ? t("باقة / منتج ثابت") : product.productType || t("غير محدد")}</b></p>
        </div>
        <div className="space-y-2">
          <h4 className="text-sm font-semibold">{t("الكمية المسموحة")}</h4>
          {Array.isArray(product.qtyValues) && product.qtyValues.length > 0
            ? <p className="text-sm">{product.qtyValues.map(String).join("، ")}</p>
            : product.qtyValues && typeof product.qtyValues === "object"
              ? <p className="text-sm">{t("من")} <b dir="ltr">{String(product.qtyValues.min ?? "—")}</b> {t("إلى")} <b dir="ltr">{String(product.qtyValues.max ?? "—")}</b></p>
              : <p className="text-sm">{t("كمية ثابتة: 1")}</p>}
        </div>
        <div className="space-y-2">
          <h4 className="text-sm font-semibold">{t("البيانات المطلوبة من المشتري")}</h4>
          {product.inputSchema.length > 0
            ? <ul className="list-disc space-y-1 ps-5 text-sm">{product.inputSchema.map((field, index) => <li key={field.key || index}>{field.label || field.key}{field.required ? " · " + t("مطلوب") : " · " + t("اختياري")} {field.type ? "(" + field.type + ")" : ""}</li>)}</ul>
            : product.params.length > 0
              ? <p className="text-sm">{product.params.join("، ")}</p>
              : <p className="text-sm text-muted">{t("لا توجد بيانات حساب مطلوبة بحسب مخطط المزود.")}</p>}
        </div>
        <p className="text-xs text-muted">{t("هذه تفاصيل الشراء المستوردة من المزود. تنفيذ الطلب الآلي غير مفعّل حتى يتم التحقق من استجابة إنشاء الطلب وحالاته.")}</p>
      </section>
    </div>
  );
}
