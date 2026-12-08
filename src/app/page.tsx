import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import { getSettings, safeUrl } from "@/lib/settings";
import { getViewer } from "@/lib/viewer";
import { getCurrencies, getSypRate, selectTolerant, toShopProducts } from "@/lib/shop";
import { Empty } from "@/components/ui";
import { BannerSlider, type Slide } from "@/components/home/BannerSlider";
import { ProductShelf } from "@/components/shop/ProductShelf";
import { CategoryCard, type CatCard } from "@/components/shop/CategoryCard";

export const dynamic = "force-dynamic";

const PCOLS = "id,name,image_url,unit,unit_price,min_qty,max_qty,target_label,categories(title,emoji,c1,c2)";

export default async function Home() {
  const sb = await supabaseServer();
  const [s, viewer, cats, bannersR, featR, newR, currencies, rate] = await Promise.all([
    getSettings(),
    getViewer(),
    selectTolerant<CatCard>((cols) => sb.from("categories").select(cols).eq("active", true).is("parent_id", null).order("sort"), "id,title,emoji,c1,c2", "image_url"),
    sb.from("banners").select("id,title_ar,subtitle_ar,image_url,link,starts_at,ends_at").eq("active", true).order("sort").limit(12),
    sb.from("products").select(PCOLS).eq("active", true).eq("is_archived", false).eq("is_featured", true).order("sort").limit(16),
    sb.from("products").select(PCOLS).eq("active", true).eq("is_archived", false).order("id", { ascending: false }).limit(12),
    getCurrencies(),
    getSypRate(),
  ]);
  const featured = await toShopProducts((featR.data ?? []) as never[]);
  const latest = await toShopProducts((newR.data ?? []) as never[]);

  const now = Date.now();
  const slides: Slide[] = (bannersR.data ?? [])
    .filter((b) => b.image_url && (!b.starts_at || Date.parse(b.starts_at) <= now) && (!b.ends_at || Date.parse(b.ends_at) >= now))
    .map((b) => ({
      id: b.id, title: b.title_ar, subtitle: b.subtitle_ar, image: safeUrl(b.image_url) ?? "",
      link: b.link && (b.link.startsWith("/") && !b.link.startsWith("//") ? b.link : safeUrl(b.link)),
    }))
    .filter((b) => b.image);

  const ann = s.announcement_active === "0" ? "" : s.announcement?.trim();
  const features = [
    [s.feature_wallet_icon || "👛", s.feature_wallet_title || "محفظة واحدة", s.feature_wallet_text || "اشحن رصيدك مرة واحدة واشترِ كل ما تريد منها."],
    [s.feature_orders_icon || "📦", s.feature_orders_title || "تتبّع طلباتك", s.feature_orders_text || "تابع حالة كل طلب من صفحة طلباتي لحظة بلحظة."],
    [s.feature_payment_icon || "💳", s.feature_payment_title || "وسائل شحن متعددة", s.feature_payment_text || "اختر طريقة الإيداع الأنسب لك من الوسائل المتاحة."],
  ] as const;

  return (
    <div>
      {s.maintenance === "1" && <div role="status" className="mb-4 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-200"><b>المتجر في وضع الصيانة</b><p className="mt-1">{s.maintenance_message_ar || "نعمل على تحسين خدماتنا، سنعود إليكم قريباً."}</p></div>}

      {slides.length ? <BannerSlider slides={slides} /> : (
        <section className="hero">
          <h1 className="m-0 max-w-xl text-3xl font-bold leading-snug md:text-4xl">{s.hero_title_ar || "اشحن ألعابك وتطبيقاتك من محفظة واحدة"}</h1>
          <p className="mt-3 max-w-lg text-[#d9e4ff]">{s.hero_subtitle_ar || "اختر المنتج، أدخل بياناتك، وتابع طلبك من حسابك."}</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/products" className="rounded-2xl bg-white px-6 py-3 font-bold text-[#1b1650]">تصفّح الخدمات</Link>
            {!viewer && <Link href="/register" className="rounded-2xl border-[1.5px] border-white/40 px-6 py-3 font-bold">أنشئ حساباً</Link>}
          </div>
        </section>
      )}

      <div className="ticker" aria-label="إعلان المتجر"><b>📢</b><span className="ticker-run">{ann || "أهلاً بكم في TAIM STORE — خدمات رقمية وشحن سريع وآمن — تابع طلباتك وإيداعاتك من حسابك — الدعم الفني جاهز لمساعدتك"}</span></div>

      {featured.length > 0 && <>
        <div className="section-head"><h2>{s.home_featured_title || "الأكثر طلباً"}</h2></div>
        <ProductShelf products={featured} currencies={currencies} rate={rate} loggedIn={!!viewer} layout="rail" />
      </>}

      <div className="section-head"><h2>{s.home_categories_title || "الأقسام"}</h2><Link href="/products">عرض الكل</Link></div>
      {!cats.length ? <Empty emoji="🗂️" title="لا توجد أقسام بعد" hint="تُضاف الأقسام من لوحة الإدارة" /> :
        <div className="cat-grid">{cats.map((c) => <CategoryCard key={c.id} c={c} />)}</div>}

      {latest.length > 0 && <>
        <div className="section-head"><h2>{s.home_latest_title || "أحدث المنتجات"}</h2><Link href="/products">المزيد</Link></div>
        <ProductShelf products={latest} currencies={currencies} rate={rate} loggedIn={!!viewer} />
      </>}

      <div className="section-head"><h2>{s.home_features_title || "لماذا TAIM STORE؟"}</h2></div>
      <div className="grid gap-3 md:grid-cols-3">
        {features.map(([icon, t, d]) => (
          <div key={t} className="rounded-3xl border-[1.5px] border-line bg-panel p-5 transition hover:border-acc">
            <div className="mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-panel2 text-2xl" aria-hidden="true">{icon}</div>
            <p className="m-0 font-bold">{t}</p><p className="mt-1 text-sm text-muted">{d}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
