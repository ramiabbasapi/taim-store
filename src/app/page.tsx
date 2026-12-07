import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import { getSettings, safeUrl } from "@/lib/settings";
import { getViewer } from "@/lib/viewer";
import { Empty } from "@/components/ui";
import { BannerSlider, type Slide } from "@/components/home/BannerSlider";
import { ProductCard, type CardProduct } from "@/components/ProductCard";

export const dynamic = "force-dynamic";

const PCOLS = "id,name,description_ar,unit,unit_price,color,is_featured,delivery_type,delivery_days,min_qty,categories(title,emoji,c1,c2)";

const FEATURES = [
  ["👛", "محفظة واحدة", "اشحن رصيدك مرة واحدة واشترِ كل ما تريد منها."],
  ["📦", "تتبّع طلباتك", "تابع حالة كل طلب من صفحة طلباتي لحظة بلحظة."],
  ["💳", "وسائل شحن متعددة", "اختر طريقة الإيداع الأنسب لك من الوسائل المتاحة."],
] as const;

export default async function Home() {
  const sb = await supabaseServer();
  const [s, viewer, catsR, bannersR, featR, newR] = await Promise.all([
    getSettings(),
    getViewer(),
    sb.from("categories").select("id,title,emoji,c1,c2").eq("active", true).is("parent_id", null).order("sort"),
    sb.from("banners").select("id,title_ar,subtitle_ar,image_url,link,starts_at,ends_at").eq("active", true).order("sort").limit(12),
    sb.from("products").select(PCOLS).eq("active", true).eq("is_archived", false).eq("is_featured", true).order("sort").limit(8),
    sb.from("products").select(PCOLS).eq("active", true).eq("is_archived", false).order("id", { ascending: false }).limit(8),
  ]);

  const now = Date.now();
  const slides: Slide[] = (bannersR.data ?? [])
    .filter((b) => b.image_url && (!b.starts_at || Date.parse(b.starts_at) <= now) && (!b.ends_at || Date.parse(b.ends_at) >= now))
    .map((b) => ({
      id: b.id, title: b.title_ar, subtitle: b.subtitle_ar, image: safeUrl(b.image_url) ?? "",
      link: b.link && (b.link.startsWith("/") && !b.link.startsWith("//") ? b.link : safeUrl(b.link)),
    }))
    .filter((b) => b.image);

  const cats = catsR.data ?? [];
  const featured = (featR.data ?? []) as unknown as CardProduct[];
  const latest = (newR.data ?? []) as unknown as CardProduct[];
  const ann = s.announcement?.trim();

  return (
    <div>
      {ann && (
        <div className="mb-4 flex items-center gap-3 rounded-2xl border-[1.5px] border-line bg-panel px-4 py-2.5 text-sm">
          <span aria-hidden="true">📢</span><p className="m-0">{ann}</p>
        </div>
      )}

      {slides.length ? <BannerSlider slides={slides} /> : (
        <section className="hero">
          <h1 className="m-0 max-w-xl text-3xl font-bold leading-snug md:text-4xl">اشحن ألعابك وتطبيقاتك من محفظة واحدة</h1>
          <p className="mt-3 max-w-lg text-[#cfe0ff]">اختر المنتج، أدخل بياناتك، وتابع طلبك من حسابك.</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/products" className="rounded-2xl bg-white px-6 py-3 font-bold text-[#0b1740]">تصفّح المنتجات</Link>
            {!viewer && <Link href="/register" className="rounded-2xl border-[1.5px] border-white/40 px-6 py-3 font-bold">أنشئ حساباً</Link>}
          </div>
        </section>
      )}

      <div className="sec-h"><h2>الأقسام</h2><Link href="/products">عرض الكل</Link></div>
      {catsR.error ? <Empty emoji="⚠️" title="تعذّر تحميل الأقسام" hint="حاول مجدداً بعد قليل" /> :
        !cats.length ? <Empty emoji="🗂️" title="لا توجد أقسام بعد" hint="تُضاف الأقسام من لوحة الإدارة" /> :
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
          {cats.map((c) => (
            <Link key={c.id} href={`/products?cat=${c.id}`} className="tile" style={{ background: `linear-gradient(135deg, ${c.c1 ?? "#1d4ed8"}, ${c.c2 ?? "#0ea5ff"})` }}>
              <span className="tile-emoji" aria-hidden="true">{c.emoji}</span>
              <span className="relative text-[17px]">{c.title}</span>
            </Link>
          ))}
        </div>}

      {featured.length > 0 && (
        <>
          <div className="sec-h"><h2>⭐ المنتجات المميزة</h2><Link href="/products">المزيد</Link></div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{featured.map((p) => <ProductCard key={p.id} p={p} />)}</div>
        </>
      )}

      {latest.length > 0 && (
        <>
          <div className="sec-h"><h2>🆕 أحدث المنتجات</h2><Link href="/products">المزيد</Link></div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{latest.map((p) => <ProductCard key={p.id} p={p} />)}</div>
        </>
      )}

      <div className="sec-h"><h2>لماذا TAIM STORE؟</h2></div>
      <div className="grid gap-3 md:grid-cols-3">
        {FEATURES.map(([icon, t, d]) => (
          <div key={t} className="rounded-3xl border-[1.5px] border-line bg-panel p-5 transition hover:border-acc">
            <div className="mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-panel2 text-2xl" aria-hidden="true">{icon}</div>
            <p className="m-0 font-bold">{t}</p><p className="mt-1 text-sm text-muted">{d}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
