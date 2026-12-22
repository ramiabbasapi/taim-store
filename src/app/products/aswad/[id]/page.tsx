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
          <p>{product.available ? t("الطلب لهذا المنتج غير متاح حالياً.") : t("هذا المنتج غير متوفر حالياً.")}</p>
        </div>
      </div>
    </div>
  );
}
