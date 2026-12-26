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

import { getStorefrontSource } from "@/lib/aswad";
import { AswadListing } from "@/components/aswad/AswadStorefront";

export const dynamic = "force-dynamic";

const PCOLS = "id,name,name_en,image_url,unit,unit_price,min_qty,max_qty,is_available,target_label,delivery_type,fulfillment,purchase_model,required_fields,optional_fields,category_id,categories(title,emoji,c1,c2)";
type Cat = CatCard & { parent_id: number | null; title_en?: string | null };

/**
 * صفحة الأقسام: بدون cat → بطاقات الأقسام الرئيسية. قسم له أقسام فرعية → بطاقاتها (+ منتجاته المباشرة).
 * قسم نهائي أو بحث → أيقونات المنتجات، والضغط عليها يفتح نافذة الشراء.
 */
export default async function Products({ searchParams }: { searchParams: Promise<{ cat?: string; q?: string; all?: string; page?: string }> }) {
  if (!hasPublicSupabaseEnv()) {
    return <div><PageHead title="المنتجات" icon="grid" back="/" /><div className="empty-state" style={{ minHeight: "50vh" }}><b>المنتجات غير متاحة حالياً</b><p>بيئة المتجر تحتاج إعداد اتصال Supabase لعرض الكتالوج الحقيقي.</p></div></div>;
  }
  const sp = await searchParams;
  if ((await getStorefrontSource()) === "aswad") return <AswadListing searchParams={sp} />;
  const cat = z.coerce.number().int().positive().safeParse(sp.cat);
  const requestedCatId = cat.success ? cat.data : null;
  const showAll = sp.all === "1";
  const q = (sp.q ?? "").trim().slice(0, 40).replace(/[%,()]/g, "");
  const sb = await supabaseServer();

  const [allCatsRaw, viewer, currencies, rate, { t, lang }, favorites] = await Promise.all([
    selectTolerant<Cat>((cols) => sb.from("categories").select(cols).eq("active", true).order("sort"), "id,title,title_en,emoji,c1,c2,parent_id", "image_url"),
    getViewer(), getCurrencies(), getSypRate(), getT(), getFavoriteIds(),
  ]);
  const allCats = allCatsRaw.map((c) => ({ ...c, title: pick(lang, c.title, c.title_en) }));
  const candidate = requestedCatId ? allCats.find((c) => c.id === requestedCatId) ?? null : null;
  const current = candidate && (candidate.parent_id === null || allCats.some((parent) => parent.id === candidate.parent_id)) ? candidate : null;
  // A hidden category (or a child of one) is not reachable through a direct URL.
  const catId = current?.id ?? null;
  const children = catId ? allCats.filter((c) => c.parent_id === catId) : allCats.filter((c) => c.parent_id === null);

  // قسم رئيسي بلا بحث: نعرض فروعه كبطاقات، ومنتجاته المباشرة تحتها إن وُجدت
  const showCards = !q && !showAll && children.length > 0;
  // When a category has subcategories, show its subcategory cards only.
  // Direct products remain reachable through search and are not mixed into the category grid.
  const showProducts = !!q || (!!catId && !showCards) || showAll;

  let list = [] as Awaited<ReturnType<typeof toShopProducts>>;
  let failed = false;
  if (showProducts) {
    let query = sb.from("products").select(PCOLS).eq("active", true).eq("is_archived", false).is("provider_id", null).is("provider_sku", null).order("sort").order("id");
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
