import Link from "next/link";
import Image from "next/image";
import { BrandMark } from "@/components/BrandMark";
import { CategoryCard } from "@/components/shop/CategoryCard";
import { PageHead, SearchPill } from "@/components/shop/PageHead";
import { Empty } from "@/components/ui";
import { getT } from "@/lib/i18n-server";
import { getSettings } from "@/lib/settings";
import { ASWAD_PAGE_SIZE, getAswadSnapshot, listAswadProducts } from "@/lib/aswad";
import type { AswadPublicProduct } from "../../../workers/aswad-catalog-sync.mjs";

/** Neutral TAIM artwork is shown until an admin assigns a TAIM gallery image. */
export function AswadImage({ image, name }: { image: string | null; name: string }) {
  return image ? <Image src={image} alt={name} fill unoptimized sizes="(max-width:640px) 30vw, 200px" /> : <BrandMark size={56} />;
}

async function Tiles({ products }: { products: AswadPublicProduct[] }) {
  const { t } = await getT();
  return (
    <div className="app-grid">
      {products.map((p) => (
        <Link key={p.id} href={`/products/aswad/${p.id}`} className="app-tile">
          <span className="app-ic" style={{ background: "linear-gradient(135deg, #6d3df0, #22d3ee)" }}>
            <AswadImage image={p.image} name={p.name} />
            {!p.available && <span className="app-status">{t("غير متوفر")}</span>}
          </span>
          <span className="app-name">{p.name}</span>
          {p.price !== null && <span className="app-price" dir="ltr">${p.price}</span>}
        </Link>
      ))}
    </div>
  );
}

const toCard = (c: { id: number; name: string }) => ({ id: c.id, title: c.name, emoji: "🗂️", c1: null, c2: null });

export async function AswadHome() {
  const [{ t }, s, snapshot, latest] = await Promise.all([getT(), getSettings(), getAswadSnapshot(), listAswadProducts({ size: 12 })]);
  const roots = (snapshot?.categories ?? []).filter((c) => c.parentId === null);
  return (
    <div>
      {s.maintenance === "1" && <div role="status" className="mb-4 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-200"><b>{t("المتجر في وضع الصيانة")}</b><p className="mt-1">{s.maintenance_message_ar || t("نعمل على تحسين خدماتنا، سنعود إليكم قريباً.")}</p></div>}
      <SearchPill placeholder={t("بحث عن خدمة أو لعبة")} />
      <div className="section-head"><h2>{t("الأقسام")}</h2><Link href="/products?all=1">{t("جميع المنتجات")}</Link></div>
      {roots.length ? <div className="cat-grid">{roots.map((c) => <CategoryCard key={c.id} c={toCard(c)} />)}</div> : <Empty emoji="🗂️" title={t("لا توجد أقسام بعد")} hint="" />}
      {latest.products.length > 0 && <><div className="section-head"><h2>{t("جميع المنتجات")}</h2><Link href="/products?all=1">{t("المزيد")}</Link></div><Tiles products={latest.products} /></>}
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
  const children = categories.filter((c) => c.parentId === catId);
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
