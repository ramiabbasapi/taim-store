import { notFound } from "next/navigation";
import { PageHead } from "@/components/shop/PageHead";
import { ProductShelf } from "@/components/shop/ProductShelf";
import { AswadImage } from "@/components/aswad/AswadStorefront";
import { getAswadBuyProduct, getAswadProduct, getStorefrontSource } from "@/lib/aswad";
import { getCurrencies, getSypRate } from "@/lib/shop";
import { getViewer } from "@/lib/viewer";
import { getT } from "@/lib/i18n-server";

export const dynamic = "force-dynamic";

export default async function AswadProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if ((await getStorefrontSource()) !== "aswad" || !/^[1-9][0-9]{0,14}$/.test(id)) notFound();
  const { t, lang } = await getT();
  const [product, buy, viewer, currencies, rate] = await Promise.all([getAswadProduct(id), getAswadBuyProduct(id, lang), getViewer(), getCurrencies(), getSypRate()]);
  if (!product) notFound();
  return (
    <div>
      <PageHead title={product.name} icon="grid" back={product.categoryId ? `/products?cat=${product.categoryId}` : "/products"} />
      <div className="product-hero">
        <span className="app-ic" style={{ background: "linear-gradient(135deg, #6d3df0, #22d3ee)" }}><AswadImage image={product.image} name={product.name} /></span>
        <div><h2>{product.name}</h2></div>
      </div>
      {buy && product.available
        ? <ProductShelf products={[buy]} currencies={currencies} rate={rate} loggedIn={!!viewer} currency={viewer?.currency ?? "USD"} favorites={[]} />
        : <p className="mt-4 text-sm opacity-80">{product.available ? t("هذا المنتج غير متاح للطلب حالياً.") : t("هذا المنتج غير متوفر حالياً.")}</p>}
    </div>
  );
}
