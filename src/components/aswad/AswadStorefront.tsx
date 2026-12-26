import { fmtUsd } from "@/components/shop/format";
import Link from "next/link";
import Image from "next/image";
import { BrandMark } from "@/components/BrandMark";
import { CategoryCard } from "@/components/shop/CategoryCard";
import { PageHead, SearchPill } from "@/components/shop/PageHead";
import { Empty } from "@/components/ui";
import { getT } from "@/lib/i18n-server";
import { getSettings, safeUrl } from "@/lib/settings";
import { supabaseServer } from "@/lib/supabase/server";
import { BannerSlider, type Slide } from "@/components/home/BannerSlider";
import { ASWAD_PAGE_SIZE, getAswadSnapshot, listAswadProducts } from "@/lib/aswad";
import type { AswadPublicProduct } from "../../../workers/aswad-catalog-sync.mjs";

/** Neutral TAIM artwork is shown until an admin assigns a TAIM gallery image. */
export function AswadImage({ image, name }: { image: string | null; name: string }) {
  return image ? <Image src={image} alt={name} fill unoptimized sizes="(max-width:640px) 30vw, 200px" /> : <BrandMark size={56} />;
}

async function Tiles({ products }: { products: AswadPublicProduct[] }) {
  const { t } = await getT();
  return (
    <div className="app-grid aswad-product-grid">
      {products.map((p) => (
        <Link key={p.id} href={`/products/aswad/${p.id}`} className="app-tile">
          <span className="app-ic" style={{ background: "linear-gradient(135deg, #6d3df0, #22d3ee)" }}>
            <AswadImage image={p.image} name={p.name} />
            <span className="app-type">{t("خدمة رقمية")}</span>
            {!p.available && <span className="app-status">{t("غير متوفر")}</span>}
          </span>
          <span className="app-name">{p.name}</span>
          {p.price !== null && <span className="app-price" dir="ltr">{fmtUsd(p.price)}</span>}
        </Link>
      ))}
    </div>
  );
}

const toCard = (c: { id: number; name: string; image?: string | null }) => ({
  id: c.id, title: c.name, emoji: "🗂️", c1: null, c2: null, image_url: c.image ?? null,
});

export async function AswadHome() {
  const sb = await supabaseServer();
  const [{ t, lang }, s, snapshot, bannersR, catalog] = await Promise.all([
    getT(),
    getSettings(),
    getAswadSnapshot(),
    sb.from("banners").select("id,title_ar,title_en,subtitle_ar,subtitle_en,image_url,link,starts_at,ends_at,duration_seconds").eq("active", true).order("sort").limit(12),
    listAswadProducts({ page: 1, size: 8 }),
  ]);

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
      id: b.id,
      title: lang === "en" && b.title_en ? b.title_en : b.title_ar || "",
      subtitle: lang === "en" && b.subtitle_en ? b.subtitle_en : b.subtitle_ar || "",
      image: resolveBannerImage(b.image_url) ?? "",
      durationSeconds: Number(b.duration_seconds) || 5,
      link: b.link && (b.link.startsWith("/") && !b.link.startsWith("//") ? b.link : safeUrl(b.link)),
    }))
    .filter((b) => b.image);

  let aswadHomeOrder: number[] = [];
  try {
    const savedOrder = JSON.parse(s.home_category_order || "{}");
    if (Array.isArray(savedOrder.aswad)) aswadHomeOrder = savedOrder.aswad.map(Number).filter(Number.isSafeInteger);
  } catch { aswadHomeOrder = []; }
  const aswadRank = new Map(aswadHomeOrder.map((id, index) => [id, index]));
  const roots = (snapshot?.categories ?? []).filter((c) => c.parentId === null)
    .sort((a, b) => (aswadRank.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (aswadRank.get(b.id) ?? Number.MAX_SAFE_INTEGER) || a.name.localeCompare(b.name, lang === "en" ? "en" : "ar"));
  const featured = catalog.products;
  const announcement = lang === "en" || s.announcement_active === "0" ? "" : s.announcement?.trim();
  const heroTitle = lang === "en"
    ? t("اشحن ألعابك وتطبيقاتك من مكان واحد")
    : s.hero_title_ar?.trim() || "كل خدماتك الرقمية… بمكان واحد";
  const heroSubtitle = lang === "en"
    ? t("اختر القسم، اكتشف الخدمة المناسبة، وتابع طلبك بسهولة.")
    : s.hero_subtitle_ar?.trim() || "تصفّح الأقسام، اعثر على الخدمة التي تبحث عنها، وشاهد تفاصيلها بوضوح قبل المتابعة.";

  return (
    <div className="aswad-home">
      {s.maintenance === "1" && <div role="status" className="mb-4 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-200"><b>{t("المتجر في وضع الصيانة")}</b><p className="mt-1">{s.maintenance_message_ar || t("نعمل على تحسين خدماتنا، سنعود إليكم قريباً.")}</p></div>}

      {slides.length ? <BannerSlider slides={slides} /> : (
        <section className="aswad-home-hero">
          <div className="aswad-home-copy">
            <span className="aswad-kicker"><BrandMark size={20} /> TAIM STORE</span>
            <h1>{heroTitle}</h1>
            <p>{heroSubtitle}</p>
            <div className="aswad-hero-actions">
              <Link href="/products" className="aswad-primary-cta">{t("تصفّح الخدمات")}</Link>
              <Link href="/about" className="aswad-secondary-cta">{t("عن المتجر")}</Link>
            </div>
            <div className="aswad-hero-points">
              <span>✦ {t("أقسام واضحة")}</span>
              <span>✦ {t("تفاصيل قبل الطلب")}</span>
              <span>✦ {t("متابعة من حسابك")}</span>
            </div>
          </div>
          <div className="aswad-hero-art" aria-hidden="true">
            <div className="aswad-orbit aswad-orbit-one" />
            <div className="aswad-orbit aswad-orbit-two" />
            <BrandMark size={154} />
            <span className="aswad-art-glow" />
          </div>
        </section>
      )}

      {announcement && <div className="ticker" aria-label={t("إعلان المتجر")}><b>📢</b><span className="ticker-run">{announcement}</span></div>}

      <div className="aswad-search-wrap">
        <div className="aswad-section-intro">
          <span>{t("اكتشف عالم TAIM")}</span>
          <h2>{t("ما الذي تبحث عنه اليوم؟")}</h2>
        </div>
        <SearchPill placeholder={t("ابحث عن لعبة أو تطبيق أو بطاقة...")} />
      </div>

      <div className="section-head aswad-section-head">
        <div><span className="aswad-eyebrow">{t("تصفّح حسب النوع")}</span><h2>{t("الأقسام الرئيسية")}</h2></div>
        <Link href="/products">{t("كل الأقسام")} <span aria-hidden="true">←</span></Link>
      </div>
      {roots.length
        ? <div className="cat-grid aswad-cat-grid">{roots.slice(0, 12).map((c) => <CategoryCard key={c.id} c={toCard(c)} />)}</div>
        : <Empty emoji="🗂️" title={t("لا توجد أقسام بعد")} hint={t("سيتم عرض الأقسام هنا بعد اكتمال مزامنة الكتالوج.")} />}

      {featured.length > 0 && <>
        <div className="section-head aswad-section-head">
          <div><span className="aswad-eyebrow">{t("من الكتالوج")}</span><h2>{t("خدمات يمكنك استكشافها")}</h2></div>
          <Link href="/products?all=1">{t("عرض جميع المنتجات")} <span aria-hidden="true">←</span></Link>
        </div>
        <Tiles products={featured} />
      </>}

      <section className="aswad-benefits">
        <div className="aswad-section-intro"><span>{t("تجربة تسوّق أوضح")}</span><h2>{t("كل شيء مرتب لتصل إلى ما تريد")}</h2></div>
        <div className="aswad-benefit-grid">
          <article className="aswad-benefit-card"><span>⌕</span><div><b>{t("ابحث بسهولة")}</b><p>{t("استخدم البحث أو تصفّح الأقسام للوصول إلى الخدمة المناسبة.")}</p></div></article>
          <article className="aswad-benefit-card"><span>▦</span><div><b>{t("اختر بوضوح")}</b><p>{t("شاهد اسم الخدمة وصورتها وسعرها المتاح قبل فتح التفاصيل.")}</p></div></article>
          <article className="aswad-benefit-card"><span>✓</span><div><b>{t("تابع طلبك")}</b><p>{t("يمكنك الرجوع إلى حسابك لمتابعة حالة طلباتك.")}</p></div></article>
        </div>
      </section>
    </div>
  );
}

export async function AswadListing({ searchParams }: { searchParams: { cat?: string; q?: string; all?: string; page?: string } }) {
  const [{ t }, snapshot] = await Promise.all([getT(), getAswadSnapshot()]);
  const categories = snapshot?.categories ?? [];
  const requested = Number(searchParams.cat) || null;
  const current = categories.find((c) => c.id === requested) ?? null;
  // An unknown category id (for example a TAIM one from an old link) falls back to the root.
  const catId = current?.id ?? null;
  const q = (searchParams.q ?? "").trim().slice(0, 40);
  const page = Math.max(1, Math.min(1000, Math.trunc(Number(searchParams.page)) || 1));
  const showAll = searchParams.all === "1";
  const children = categories.filter((c) => c.parentId === catId).sort((a, b) => a.name.localeCompare(b.name));
  const showProducts = !!q || showAll || !!catId;
  const { products, total } = showProducts ? await listAswadProducts({ categoryId: catId, q, page }) : { products: [], total: 0 };
  const showCards = !q && !showAll && children.length > 0;
  const pages = Math.ceil(total / ASWAD_PAGE_SIZE);
  const href = (next: number) => {
    const search = new URLSearchParams({ page: String(next) });
    if (catId) search.set("cat", String(catId));
    if (q) search.set("q", q);
    if (showAll) search.set("all", "1");
    return `/products?${search}`;
  };
  const title = q ? `${t("نتائج")} «${q}»` : showAll ? t("جميع المنتجات") : current?.name ?? t("كل الخدمات");
  return (
    <div>
      <PageHead title={title} icon="grid" back={current?.parentId ? `/products?cat=${current.parentId}` : catId ? "/products" : "/"} />
      <SearchPill q={q} cat={catId} />
      {showCards && <div className="cat-grid">{children.map((c) => <CategoryCard key={c.id} c={toCard(c)} />)}</div>}
      {products.length > 0 ? <div style={showCards ? { marginTop: 30 } : undefined}><Tiles products={products} /></div>
        : !showCards && <Empty emoji="🔎" title={t("لا نتائج")} hint={t("جرّب كلمة بحث أخرى أو قسماً آخر")} />}
      {pages > 1 && <nav className="mt-6 flex items-center justify-center gap-4 text-sm">
        {page > 1 && <Link href={href(page - 1)}>‹</Link>}<span dir="ltr">{page} / {pages}</span>{page < pages && <Link href={href(page + 1)}>›</Link>}
      </nav>}
    </div>
  );
}
