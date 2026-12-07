import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import { Card, Empty } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function Home() {
  const sb = await supabaseServer();
  const [{ data: cats, error }, { data: banners }] = await Promise.all([
    sb.from("categories").select("id,title,emoji,c1,c2").eq("active", true).order("sort"),
    sb.from("banners").select("*").limit(3),
  ]);
  const ann = (await sb.from("settings").select("value").eq("key", "announcement").maybeSingle()).data?.value;
  return (
    <div className="space-y-6">
      {ann && <Card>{ann}</Card>}
      {banners && banners.length > 0 && <p className="text-muted">{banners.length} عروض نشطة</p>}
      <h1 className="text-2xl font-bold">ماذا تريد أن تشحن؟</h1>
      {error ? <Empty title="تعذّر تحميل الأقسام" hint="حاول مجدداً بعد قليل" /> :
        !cats?.length ? <Empty title="لا توجد أقسام بعد" hint="تُضاف الأقسام من لوحة الإدارة" /> :
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
          {cats.map((c) => (
            <Link key={c.id} href={`/products?cat=${c.id}`}
              className="rounded-3xl p-5 font-bold text-white" style={{ background: `linear-gradient(135deg, ${c.c1 ?? "#1d4ed8"}, ${c.c2 ?? "#0ea5ff"})` }}>
              <span className="text-3xl">{c.emoji}</span><br />{c.title}
            </Link>
          ))}
        </div>}
    </div>
  );
}
