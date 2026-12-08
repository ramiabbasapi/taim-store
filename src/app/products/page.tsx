import { z } from "zod";
import { supabaseServer } from "@/lib/supabase/server";
import { getViewer } from "@/lib/viewer";
import { getCurrencies, getSypRate, selectTolerant, toShopProducts } from "@/lib/shop";
import { Empty } from "@/components/ui";
import { ProductShelf } from "@/components/shop/ProductShelf";
import { CategoryCard, type CatCard } from "@/components/shop/CategoryCard";
import { PageHead, SearchPill } from "@/components/shop/PageHead";

export const dynamic = "force-dynamic";

const PCOLS = "id,name,image_url,unit,unit_price,min_qty,max_qty,target_label,category_id,categories(title,emoji,c1,c2)";
type Cat = CatCard & { parent_id: number | null };

/**
 * صفحة الأقسام: بدون cat → بطاقات الأقسام الرئيسية. قسم له أقسام فرعية → بطاقاتها (+ منتجاته المباشرة).
 * قسم نهائي أو بحث → أيقونات المنتجات، والضغط عليها يفتح نافذة الشراء.
 */
export default async function Products({ searchParams }: { searchParams: Promise<{ cat?: string; q?: string }> }) {
  const sp = await searchParams;
  const cat = z.coerce.number().int().positive().safeParse(sp.cat);
  const catId = cat.success ? cat.data : null;
  const q = (sp.q ?? "").trim().slice(0, 40).replace(/[%,()]/g, "");
  const sb = await supabaseServer();

  const [allCats, viewer, currencies, rate] = await Promise.all([
    selectTolerant<Cat>((cols) => sb.from("categories").select(cols).eq("active", true).order("sort"), "id,title,emoji,c1,c2,parent_id", "image_url"),
    getViewer(), getCurrencies(), getSypRate(),
  ]);
  const current = catId ? allCats.find((c) => c.id === catId) ?? null : null;
  const children = catId ? allCats.filter((c) => c.parent_id === catId) : allCats.filter((c) => c.parent_id === null);

  // قسم رئيسي بلا بحث: نعرض فروعه كبطاقات، ومنتجاته المباشرة تحتها إن وُجدت
  const showCards = !q && children.length > 0;
  const showProducts = !!q || !!catId;

  let list = [] as Awaited<ReturnType<typeof toShopProducts>>;
  let failed = false;
  if (showProducts) {
    let query = sb.from("products").select(PCOLS).eq("active", true).eq("is_archived", false).order("sort").order("id");
    if (catId) query = showCards ? query.eq("category_id", catId) : query.in("category_id", [catId, ...children.map((c) => c.id)]);
    if (q) query = query.ilike("name", `%${q}%`);
    const { data, error } = await query;
    failed = !!error;
    list = await toShopProducts((data ?? []) as never[]);
  }

  const title = q ? `نتائج «${q}»` : current?.title ?? "كل الخدمات";
  const back = current?.parent_id ? `/products?cat=${current.parent_id}` : catId ? "/products" : "/";

  return (
    <div>
      <PageHead title={title} icon="grid" back={back} />
      <SearchPill q={q} cat={catId} />

      {showCards && <div className="cat-grid">{children.map((c) => <CategoryCard key={c.id} c={c} />)}</div>}

      {showProducts && (failed ? <Empty emoji="⚠️" title="تعذّر تحميل المنتجات" hint="حاول مجدداً بعد قليل" /> :
        list.length ? <div style={showCards ? { marginTop: 30 } : undefined}><ProductShelf products={list} currencies={currencies} rate={rate} loggedIn={!!viewer} /></div> :
        !showCards ? <Empty emoji="🔎" title="لا نتائج" hint="جرّب كلمة بحث أخرى أو قسماً آخر" /> : null)}

      {!showProducts && !showCards && <Empty emoji="🗂️" title="لا توجد أقسام بعد" hint="تُضاف الأقسام من لوحة الإدارة" />}
    </div>
  );
}
