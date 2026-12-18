import { requireUser } from "@/lib/auth";
import { getCurrencies, getSypRate, toShopProducts } from "@/lib/shop";
import { getT } from "@/lib/i18n-server";
import { Empty } from "@/components/ui";
import { PageHead } from "@/components/shop/PageHead";
import { ProductShelf } from "@/components/shop/ProductShelf";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

export default async function Favorites() {
  const { sb } = await requireUser();
  const { t, lang } = await getT();
  const settings = await getSettings();
  const catalogSource = settings.catalog_source === "alzaeem" ? "alzaeem" : "taim";
  const { data: favs } = await sb.from("favorites").select("product_id").order("created_at", { ascending: false });
  const ids = (favs ?? []).map((f) => Number(f.product_id));
  const [{ data }, currencies, rate] = await Promise.all([
    ids.length
      ? (catalogSource === "alzaeem"
        ? sb.from("products").select("id,name,name_en,image_url,unit,unit_price,min_qty,max_qty,target_label,delivery_type,fulfillment,categories(title,emoji,c1,c2)").in("id", ids).eq("active", true).eq("is_archived", false).eq("provider_id", 3)
        : sb.from("products").select("id,name,name_en,image_url,unit,unit_price,min_qty,max_qty,target_label,delivery_type,fulfillment,categories(title,emoji,c1,c2)").in("id", ids).eq("active", true).eq("is_archived", false).or("provider_id.is.null,provider_id.neq.3"))
      : Promise.resolve({ data: [] as never[] }),
    getCurrencies(), getSypRate(),
  ]);
  const list = await toShopProducts((data ?? []) as never[], lang);
  return (
    <div>
      <PageHead title={t("المفضلة")} icon="heart" back="/" />
      {list.length ? <ProductShelf products={list} currencies={currencies} rate={rate} loggedIn favorites={list.map((p) => p.id)} /> : <Empty emoji="💜" title={t("لا توجد منتجات في المفضلة")} hint={t("اضغط على القلب داخل نافذة الشراء لإضافة منتج")} />}
    </div>
  );
}
