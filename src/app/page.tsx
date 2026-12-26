import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import { getSettings, safeUrl } from "@/lib/settings";
import { getViewer } from "@/lib/viewer";
import { getCurrencies, getFavoriteIds, getSypRate, selectTolerant, toShopProducts } from "@/lib/shop";
import { getT } from "@/lib/i18n-server";
import { pick } from "@/lib/i18n";
import { Empty } from "@/components/ui";
import { BannerSlider, type Slide } from "@/components/home/BannerSlider";
import { ProductShelf } from "@/components/shop/ProductShelf";
import { CategoryCard, type CatCard } from "@/components/shop/CategoryCard";
import { SearchPill } from "@/components/shop/PageHead";
import { hasPublicSupabaseEnv } from "@/lib/env";

import { getStorefrontSource } from "@/lib/aswad";
import { AswadHome } from "@/components/aswad/AswadStorefront";

export const dynamic = "force-dynamic";

const PCOLS = "id,name,name_en,image_url,unit,unit_price,min_qty,max_qty,is_available,target_label,delivery_type,fulfillment,purchase_model,required_fields,optional_fields,categories(title,emoji,c1,c2)";

export default async function Home() {
  if (!hasPublicSupabaseEnv()) {
    return (
      <div className="empty-state" style={{ minHeight: "60vh" }}>
        <b>بيئة المتجر غير متصلة بقاعدة البيانات حالياً</b>
        <p>تحتاج متغيرات Supabase العامة لتظهر الأقسام والمنتجات الحقيقية.</p>
        <Link href="/about" className="btn-ghost">معلومات المتجر</Link>
      </div>
    );
  }
  if ((await getStorefrontSource()) === "aswad") return <AswadHome />;
  const sb = await supabaseServer();
  const [s, { t, lang }, favorites, viewer, catsRaw, bannersR, featR, newR, currencies, rate] = await Promise.all([
    getSettings(), getT(), getFavoriteIds(),
    getViewer(),
    selectTolerant<CatCard & { title_en?: string | null }>((cols) => sb.from("categories").select(cols).eq("active", true).is("parent_id", null).order("sort"), "id,title,title_en,emoji,c1,c2", "image_url"),
    sb.from("banners").select("id,title_ar,title_en,subtitle_ar,subtitle_en,image_url,link,starts_at,ends_at,duration_seconds").eq("active", true).order("sort").limit(12),
    sb.from("products").select(PCOLS).eq("active", true).eq("is_archived", false).is("provider_id", null).is("provider_sku", null).eq("is_featured", true).order("sort").limit(16),
    sb.from("products").select(PCOLS).eq("active", true).eq("is_archived", false).is("provider_id", null).is("provider_sku", null).order("id", { ascending: false }).limit(12),
    getCurrencies(),
    getSypRate(),
  ]);
  let homeCategoryOrder: number[] = [];
  try {
    const savedOrder = JSON.parse(s.home_category_order || "{}");
    if (Array.isArray(savedOrder.taim)) homeCategoryOrder = savedOrder.taim.map(Number).filter(Number.isSafeInteger);
  } catch { homeCategoryOrder = []; }
  const categoryRank = new Map(homeCategoryOrder.map((id, index) => [id, index]));
  const originalCategoryPosition = new Map(catsRaw.map((category, index) => [category.id, index]));
  const cats = catsRaw
    .map((c) => ({ ...c, title: pick(lang, c.title, c.title_en) }))
    .sort((a, b) => (categoryRank.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (categoryRank.get(b.id) ?? Number.MAX_SAFE_INTEGER) || (originalCategoryPosition.get(a.id) ?? 0) - (originalCategoryPosition.get(b.id) ?? 0));
  const catalogLoadError = Boolean(featR.error || newR.error);
  const featuredRows = (featR.data ?? []) as never[];
  const featuredIds = new Set((featuredRows as { id: number }[]).map((product) => product.id));
  const latestRows = ((newR.data ?? []) as { id: number }[]).filter((product) => !featuredIds.has(product.id));
  // Load variants for both shelves in one round-trip instead of querying once per shelf.
  const combinedProducts = await toShopProducts([...featuredRows, ...latestRows] as never[], lang);
  const featured = combinedProducts.filter((product) => featuredIds.has(product.id));
  const latest = combinedProducts.filter((product) => !featuredIds.has(product.id));
  const own = (key: string, fb: string) => (lang === "en" ? t(fb) : s[key]?.trim() || fb);

  const now = Date.now();
  const resolveBannerImage = (value: string | null) => {
    const url = safeUrl(value ?? undefined);
    if (!url) return null;
    try {
      const parsed = new URL(url);
      const blobPrefix = "/ramiabbasapi/taim-store/blob/main/public/";
      const rawPrefix = "/ramiabbasapi/taim-store/main/public/";
      if (parsed.hostname === "github.com" && parsed.pathname.startsWith(blobPrefix)) {
        const assetPath = parsed.pathname.slice(blobPrefix.length);
        if (assetPath.startsWith("images/banners/")) return `/${assetPath}`;
      }
      if (parsed.hostname === "raw.githubusercontent.com" && parsed.pathname.startsWith(rawPrefix)) {
        const assetPath = parsed.pathname.slice(rawPrefix.length);
        if (assetPath.startsWith("images/banners/")) return `/${assetPath}`;
      }
      return url;
    } catch { return null; }
  };

  const slides: Slide[] = (bannersR.data ?? [])
    .filter((b) => b.image_url && (!b.starts_at || Date.parse(b.starts_at) <= now) && (!b.ends_at || Date.parse(b.ends_at) >= now))
    .map((b) => ({
      id: b.id, title: lang === "en" && b.title_en ? b.title_en : b.title_ar, subtitle: lang === "en" && b.subtitle_en ? b.subtitle_en : b.subtitle_ar, image: resolveBannerImage(b.image_url) ?? "", durationSeconds: Number(b.duration_seconds)||5,
      link: b.link && (b.link.startsWith("/") && !b.link.startsWith("//") ? b.link : safeUrl(b.link)),
    }))
    .filter((b) => b.image);

  const ann = lang === "en" ? "" : s.announcement_active === "0" ? "" : s.announcement?.trim();
  const features = [
    [s.feature_wallet_icon || "👛", own("feature_wallet_title", "محفظة واحدة"), own("feature_wallet_text", "اشحن رصيدك مرة واحدة واشترِ كل ما تريد منها.")],
    [s.feature_orders_icon || "📦", own("feature_orders_title", "تتبّع طلباتك"), own("feature_orders_text", "تابع حالة كل طلب من صفحة طلباتي لحظة بلحظة.")],
    [s.feature_payment_icon || "💳", own("feature_payment_title", "وسائل شحن متعددة"), own("feature_payment_text", "اختر طريقة الإيداع الأنسب لك من الوسائل المتاحة.")],
  ] as const;

  return (
    <div>
      {s.maintenance === "1" && <div role="status" className="mb-4 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-200"><b>{t("المتجر في وضع الصيانة")}</b><p className="mt-1">{lang === "en" ? t("نعمل على تحسين خدماتنا، سنعود إليكم قريباً.") : s.maintenance_message_ar || "نعمل على تحسين خدماتنا، سنعود إليكم قريباً."}</p></div>}

      {slides.length ? <BannerSlider slides={slides} /> : (
        <section className="hero">
          <span className="hero-kicker">{t("متجر رقمي موثوق")}</span>
          <h1 className="m-0 max-w-xl text-3xl font-bold leading-snug md:text-4xl">{own("hero_title_ar", "اشحن ألعابك وتطبيقاتك من محفظة واحدة")}</h1>
          <p className="mt-3 max-w-lg text-[#d9e4ff]">{own("hero_subtitle_ar", "اختر المنتج، أدخل بياناتك، وتابع طلبك من حسابك.")}</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/products" className="rounded-2xl bg-white px-6 py-3 font-bold text-[#1b1650]">{t("تصفّح الخدمات")}</Link>
            {!viewer && <Link href="/register" className="rounded-2xl border-[1.5px] border-white/40 px-6 py-3 font-bold">{t("أنشئ حساباً")}</Link>}
          </div>
          <div className="hero-meta"><span>شحن رقمي · تنفيذ يدوي أو آلي · متابعة آمنة للطلبات</span></div>
        </section>
      )}

      <div className="ticker" aria-label={t("إعلان المتجر")}><b>📢</b><span className="ticker-run">{ann || t("أهلاً بكم في TAIM STORE — خدمات رقمية وشحن سريع وآمن — تابع طلباتك وإيداعاتك من حسابك — الدعم الفني جاهز لمساعدتك")}</span></div>
      <SearchPill placeholder={t("بحث عن خدمة أو لعبة")} />

      {catalogLoadError && (
        <div role="alert" className="mt-4 rounded-2xl border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-sm text-amber-100">
          تعذّر تحميل كتالوج المنتجات. يرجى التحقق من تحديث قاعدة البيانات وتطبيق migrations الخاصة بنماذج الشراء قبل إعادة المحاولة.
        </div>
      )}

      <div className="section-head"><h2>{own("home_categories_title", "الأقسام")}</h2><Link href="/products">{t("عرض الكل")}</Link></div>
      {!cats.length ? <Empty emoji="🗂️" title={t("لا توجد أقسام بعد")} hint={t("تُضاف الأقسام من لوحة الإدارة")} /> :
        <div className="cat-grid">{cats.map((c) => <CategoryCard key={c.id} c={c} />)}</div>}

      {featured.length > 0 && <>
        <div className="section-head"><h2>{own("home_featured_title", "الأكثر طلباً")}</h2></div>
        <ProductShelf products={featured} currencies={currencies} rate={rate} loggedIn={!!viewer} currency={viewer?.currency ?? "USD"} favorites={favorites} layout="rail" />
      </>}



      {latest.length > 0 && <>
        <div className="section-head"><h2>{own("home_latest_title", "أحدث المنتجات")}</h2><Link href="/products">{t("المزيد")}</Link></div>
        <ProductShelf products={latest} currencies={currencies} rate={rate} loggedIn={!!viewer} currency={viewer?.currency ?? "USD"} favorites={favorites} />
      </>}

      <div className="section-head"><h2>{own("home_features_title", "لماذا TAIM STORE؟")}</h2></div>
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
