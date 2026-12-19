import Image from "next/image";
import { notFound } from "next/navigation";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase/server";
import { getViewer } from "@/lib/viewer";
import { getCurrencies, getFavoriteIds, getSypRate, toShopProducts } from "@/lib/shop";
import { getT } from "@/lib/i18n-server";
import { pick } from "@/lib/i18n";
import { PageHead } from "@/components/shop/PageHead";
import { ProductBuy } from "@/components/shop/ProductBuy";
import { fmtCurrency } from "@/components/shop/format";
import { hasPublicSupabaseEnv } from "@/lib/env";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const id = z.coerce.number().int().positive().safeParse((await params).id);
  if (!id.success) notFound();
  if (!hasPublicSupabaseEnv()) {
    return <div><PageHead title="تفاصيل المنتج" icon="grid" back="/products" /><div className="empty-state" style={{ minHeight:"50vh" }}><b>تفاصيل المنتج غير متاحة حالياً</b><p>بيئة المتجر تحتاج إعداد اتصال Supabase لعرض بيانات المنتج الحقيقية.</p></div></div>;
  }
  const sb = await supabaseServer();
  const { data: p } = await sb.from("products")
    .select("id,name,name_en,image_url,description_ar,description_en,requirements_en,unit,unit_price,min_qty,max_qty,is_available,target_label,delivery_type,fulfillment,purchase_model,required_fields,optional_fields,requirements_ar,category_id,provider_id,categories(title,emoji,c1,c2)")
    .eq("id", id.data).eq("active", true).eq("is_archived", false).maybeSingle();
  if (!p) notFound();
  const settings = await getSettings();
  const catalogSource = settings.catalog_source === "alzaeem" ? "alzaeem" : "taim";
  const belongsToSelectedCatalog = catalogSource === "alzaeem"
    ? Number(p.provider_id) === 3
    : p.provider_id === null;
  if (!belongsToSelectedCatalog) notFound();
  const { t, lang } = await getT();
  const [[shop], viewer, currencies, rate, favorites] = await Promise.all([toShopProducts([p as never], lang), getViewer(), getCurrencies(), getSypRate(), getFavoriteIds()]);
  const desc = pick(lang, p.description_ar, p.description_en);
  const reqs = pick(lang, p.requirements_ar, p.requirements_en);
  const from = shop.variants.length ? Math.min(...shop.variants.map((v) => v.price)) : shop.unitPrice;

  return (
    <div>
      <PageHead title={shop.name} icon="grid" back={p.category_id ? `/products?cat=${p.category_id}` : "/products"} />
      <div className="product-hero">
        <span className="app-ic" style={{ background: `linear-gradient(135deg, ${shop.c1}, ${shop.c2})` }}>
          {shop.image ? <Image src={shop.image} alt={shop.name} fill unoptimized sizes="200px" /> : <span className="app-emoji" aria-hidden="true">{shop.emoji}</span>}
          {!shop.isAvailable && <span style={{ position: "absolute", zIndex: 5, top: "42%", left: "-18%", width: "136%", transform: "rotate(-35deg)", background: "rgba(185, 28, 28, 0.94)", color: "#fff", textAlign: "center", fontWeight: 800, fontSize: 12, padding: "7px 0", pointerEvents: "none" }}>غير متوفر</span>}
        </span>
        <div>
          <span className="product-kind">{shop.purchaseKind === "topup" ? "شحن ألعاب وحسابات" : shop.purchaseKind === "card" ? "بطاقات رقمية" : "خدمات رقمية"}</span>
          <h2>{shop.name}</h2>
          {desc && <p>{desc}</p>}
          <div className="price">{shop.variants.length ? t("ابتداءً من") + " " : ""}{fmtCurrency(from, viewer?.currency ?? "USD", rate, t("ل.س"))}</div>
          <ProductBuy product={shop} currencies={currencies} rate={rate} loggedIn={!!viewer} preferredCurrency={viewer?.currency ?? "USD"} favorite={favorites.includes(shop.id)} />
        </div>
      </div>
      {reqs && <div className="panel"><h2>{t("المتطلبات")}</h2><p className="sub" style={{ margin: 0, lineHeight: 1.9, whiteSpace: "pre-wrap" }}>{reqs}</p></div>}
    </div>
  );
}
