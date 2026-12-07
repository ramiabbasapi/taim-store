import Link from "next/link";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase/server";
import { Empty } from "@/components/ui";
import { ProductCard, type CardProduct } from "@/components/ProductCard";

export const dynamic = "force-dynamic";

const PCOLS = "id,name,description_ar,short_description_ar,unit,unit_price,color,is_featured,delivery_type,delivery_days,min_qty,category_id,categories(title,emoji,c1,c2)";

export default async function Products({ searchParams }: { searchParams: Promise<{ cat?: string; q?: string }> }) {
  const sp = await searchParams;
  const cat = z.coerce.number().int().positive().safeParse(sp.cat);
  const q = (sp.q ?? "").trim().slice(0, 40).replace(/[%,()]/g, "");
  const sb = await supabaseServer();

  const { data: allCats } = await sb.from("categories").select("id,title,emoji,parent_id").eq("active", true).order("sort");
  const tops = (allCats ?? []).filter((c) => c.parent_id === null);
  // اختيار قسم رئيسي يشمل منتجات أقسامه الفرعية أيضاً
  const ids = cat.success ? [cat.data, ...(allCats ?? []).filter((c) => c.parent_id === cat.data).map((c) => c.id)] : null;

  let query = sb.from("products").select(PCOLS).eq("active", true).eq("is_archived", false).order("sort").order("id");
  if (ids) query = query.in("category_id", ids);
  if (q) query = query.ilike("name", `%${q}%`);
  const { data, error } = await query;
  const list = (data ?? []) as unknown as CardProduct[];

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h1 className="m-0 text-2xl font-bold">المنتجات</h1>
        {!error && <p className="m-0 text-sm text-muted">{list.length} منتج{q ? ` لعبارة «${q}»` : ""}</p>}
      </div>

      <nav className="no-sb -mx-4 mt-4 flex gap-2 overflow-x-auto px-4 pb-2" aria-label="الأقسام">
        <Link href={q ? `/products?q=${encodeURIComponent(q)}` : "/products"} className="chip" aria-current={!cat.success}>الكل</Link>
        {tops.map((c) => (
          <Link key={c.id} href={`/products?cat=${c.id}${q ? `&q=${encodeURIComponent(q)}` : ""}`} className="chip" aria-current={cat.success && cat.data === c.id}>
            <span aria-hidden="true">{c.emoji}</span>{c.title}
          </Link>
        ))}
      </nav>

      <div className="mt-4">
        {error ? <Empty emoji="⚠️" title="تعذّر تحميل المنتجات" hint="حاول مجدداً بعد قليل" /> :
          !list.length ? <Empty emoji="🔎" title="لا نتائج" hint="جرّب كلمة بحث أخرى أو قسماً آخر" /> :
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{list.map((p) => <ProductCard key={p.id} p={p} />)}</div>}
      </div>
    </div>
  );
}
