import Link from "next/link";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase/server";
import { Card, Empty } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function Products({ searchParams }: { searchParams: Promise<{ cat?: string; q?: string }> }) {
  const sp = await searchParams;
  const cat = z.coerce.number().int().positive().safeParse(sp.cat);
  const q = (sp.q ?? "").trim().slice(0, 40).replace(/[%,()]/g, "");
  const sb = await supabaseServer();
  let query = sb.from("products").select("id,name,unit,unit_price,color,category_id").eq("active", true).eq("is_archived", false).order("sort").order("id");
  if (cat.success) query = query.eq("category_id", cat.data);
  if (q) query = query.ilike("name", `%${q}%`);
  const { data, error } = await query;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">المنتجات</h1>
      <form className="flex gap-2"><input name="q" defaultValue={q} placeholder="ابحث عن منتج…" className="flex-1 rounded-xl border-[1.5px] border-line bg-panel2 px-4 py-3" /></form>
      {error ? <Empty title="تعذّر تحميل المنتجات" hint="حاول مجدداً بعد قليل" /> :
        !data?.length ? <Empty title="لا نتائج" hint="جرّب كلمة بحث أخرى أو قسماً آخر" /> :
        <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3">
          {data.map((p) => (
            <Link key={p.id} href={`/products/${p.id}`}>
              <Card className="h-full hover:border-acc">
                <span className="inline-block h-3 w-3 rounded-full" style={{ background: p.color ?? "var(--acc)" }} />
                <p className="mt-2 font-bold">{p.name}</p>
                <p className="text-sm text-muted">{Number(p.unit_price)} $ / {p.unit}</p>
              </Card>
            </Link>
          ))}
        </div>}
    </div>
  );
}
