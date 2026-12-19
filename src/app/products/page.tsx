import { z } from "zod";
import { supabaseServer } from "@/lib/supabase/server";
import { getViewer } from "@/lib/viewer";
import { getCurrencies, getFavoriteIds, getSypRate, selectTolerant, toShopProducts } from "@/lib/shop";
import { getT } from "@/lib/i18n-server";
import { pick } from "@/lib/i18n";
import { Empty } from "@/components/ui";
import { ProductShelf } from "@/components/shop/ProductShelf";
import { CategoryCard, type CatCard } from "@/components/shop/CategoryCard";
import { PageHead, SearchPill } from "@/components/shop/PageHead";
import { hasPublicSupabaseEnv } from "@/lib/env";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

const PCOLS = "id,name,name_en,image_url,unit,unit_price,min_qty,max_qty,is_available,target_label,delivery_type,fulfillment,purchase_model,required_fields,optional_fields,category_id,categories(title,emoji,c1,c2)";
type Cat = CatCard & { parent_id: number | null; title_en?: string | null };

/**
 * صفحة الأقسام: بدون cat → بطاقات الأقسام الرئيسية. قسم له أقسام فرعية → بطاقاتها (+ منتجاته المباشرة).
 * قسم نهائي أو بحث → أيقونات المنتجات، والضغط عليها يفتح نافذة الشراء.
 */
export default async function Products({ searchParams }: { searchParams: Promise<{ cat?: string; q?: string; all?: string }> }) {
  if (!hasPublicSupabaseEnv()) {
    return <div><PageHead title="المنتجات" icon="grid" back="/" /><div className="empty-state" style={{ minHeight: "50vh" }}><b>المنتجات غير متاحة حالياً</b><p>بيئة المتجر تحتاج إعداد اتصال Supabase لعرض الكتالوج الحقيقي.</p></div></div>;
  }
  const sp = await searchParams;
  const cat = z.coerce.number().int().positive().safeParse(sp.cat);
  const catId = cat.success ? cat.data : null;
  const showAll = sp.all === "1";
  const q = (sp.q ?? "").trim().slice(0, 40).replace(/[%,()]/g, "");
  const sb = await supabaseServer();
  const settings = await getSettings();
  const catalogSource = settings.catalog_source === "alzaeem" ? "alzaeem" : "taim";

  const [allCatsRaw, viewer, currencies, rate, { t, lang }, favorites] = await Promise.all([
    selectTolerant<Cat>((cols) => {
      const query = sb.from("categories").select(cols).eq("active", true).order("sort");
      return catalogSource === "alzaeem" ? query.like("slug", "alzaeem-cat-%") : query.or("slug.is.null,slug.not.like.alzaeem-cat-%");
    }, "id,title,title_en,emoji,c1,c2,parent_id", "image_url"),
    getViewer(), getCurrencies(), getSypRate(), getT(), getFavoriteIds(),
  ]);
  const allCats = allCatsRaw.map((c) => ({ ...c, title: pick(lang, c.title, c.title_en) }));
  const current = catId ? allCats.find((c) => c.id === catId) ?? null : null;
  const children = catId ? allCats.filter((c) => c.parent_id === catId) : allCats.filter((c) => c.parent_id === null);

  // عند اختيار كتالوج Alzaeem، القسم الذي يملك فروعاً يعرض الفروع فقط.
  // لا نعرض أي منتجات مباشرة من القسم الأب؛ المنتجات تظهر داخل القسم النهائي فقط.
  const showCards = !q && !showAll && children.length > 0;
  // A parent category with children is a navigation level, not a product shelf.
  // Do not mix products assigned directly to the parent with its subcategory cards.
  const showProducts = !!q || showAll || (!!catId && !showCards);

  let list = [] as Awaited<ReturnType<typeof toShopProducts>>;
  let failed = false;
  if (showProducts) {
    let query = sb.from("products").select(PCOLS).eq("active", true).eq("is_archived", false).order("sort").order("id");
    query = catalogSource === "alzaeem"
      ? query.eq("provider_id", 3)
      : query.is("provider_id", null);
    if (catId) query = showCards ? query.eq("category_id", catId) : query.in("category_id", [catId, ...children.map((c) => c.id)]);
    if (q) query = query.ilike("name", `%${q}%`);
    const { data, error } = await query;
    failed = !!error;
    list = await toShopProducts((data ?? []) as never[], lang);
  }

  const title = q ? `${t("نتائج")} «${q}»` : showAll ? t("جميع المنتجات") : current?.title ?? t("كل الخدمات");
  const back = current?.parent_id ? `/products?cat=${current.parent_id}` : catId ? "/products" : "/";

  return (
    <div>
      <PageHead title={title} icon="grid" back={back} />
      <SearchPill q={q} cat={catId} />

      {showCards && <div className="cat-grid">{children.map((c) => <CategoryCard key={c.id} c={c} />)}</div>}

      {showProducts && (failed ? <Empty emoji="⚠️" title={t("تعذّر تحميل المنتجات")} hint={t("حاول مجدداً بعد قليل")} /> :
        list.length ? <div style={showCards ? { marginTop: 30 } : undefined}><ProductShelf products={list} currencies={currencies} rate={rate} loggedIn={!!viewer} currency={viewer?.currency ?? "USD"} favorites={favorites} /></div> :
        !showCards ? <Empty emoji="🔎" title={t("لا نتائج")} hint={t("جرّب كلمة بحث أخرى أو قسماً آخر")} /> : null)}

      {!showProducts && !showCards && <Empty emoji="🗂️" title={t("لا توجد أقسام بعد")} hint={t("تُضاف الأقسام من لوحة الإدارة")} />}
    </div>
  );
}
