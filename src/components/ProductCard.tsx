import Link from "next/link";
import Image from "next/image";

export type CardProduct = {
  id: number; name: string; image_url?: string | null; description_ar: string | null; short_description_ar?: string | null; unit: string; unit_price: number | string;
  color: string | null; is_featured: boolean | null; is_available?: boolean; delivery_type: string | null; delivery_days: number | null; min_qty: number | null;
  categories?: { title: string; emoji: string | null; c1: string | null; c2: string | null } | null;
};

const fmt = (n: number | string) => new Intl.NumberFormat("en-US", { maximumFractionDigits: 4 }).format(Number(n));

export function ProductCard({ p }: { p: CardProduct }) {
  const c = p.categories;
  const from = c?.c1 ?? p.color ?? "#1d4ed8";
  const to = c?.c2 ?? "#0ea5ff";
  const auto = p.delivery_type === "api";
  return (
    <Link href={`/products/${p.id}`} className="pcard">
      <div className="pcard-cover" style={{ background: `linear-gradient(135deg, ${from}, ${to})`, position: "relative", overflow: "hidden" }}>
        {p.image_url ? <Image src={p.image_url} alt={p.name} fill unoptimized sizes="(max-width: 640px) 100vw, 25vw" className="object-cover"/> : <span className="pcard-emoji" aria-hidden="true">{c?.emoji ?? "🎮"}</span>}
        {p.is_featured && <span className="pbadge" style={{ insetInlineEnd: 10 }}>⭐ مميز</span>}
        {p.is_available === false && <span style={{ position: "absolute", zIndex: 5, top: "42%", left: "-18%", width: "136%", transform: "rotate(-35deg)", background: "rgba(185, 28, 28, 0.94)", color: "#fff", textAlign: "center", fontWeight: 800, fontSize: 12, padding: "7px 0", pointerEvents: "none" }}>غير متوفر</span>}
        <span className="pbadge" style={{ insetInlineStart: 10 }}>{auto ? "⚡ تنفيذ آلي" : "🕐 تنفيذ يدوي"}</span>
      </div>
      <div className="flex flex-1 flex-col p-4">
        {c && <p className="text-xs text-muted">{c.title}</p>}
        <h3 className="mt-0.5 text-[17px] font-bold leading-snug">{p.name}</h3>
        <div className="pdesc">
          <p>{p.short_description_ar?.trim() || p.description_ar?.trim() || "اطلب الآن وسيصلك التنفيذ بعد التحقق من بياناتك."}</p>
          <div className="pmeta">
            {p.unit && <span>الوحدة: {p.unit}</span>}
            {p.min_qty ? <span>أقل كمية: {fmt(p.min_qty)}</span> : null}
            {p.delivery_days ? <span>خلال {p.delivery_days} يوم</span> : null}
          </div>
        </div>
        <div className="mt-auto flex items-end justify-between pt-4">
          <div><span className="text-xl font-bold text-acc" dir="ltr">${fmt(p.unit_price)}</span>{p.unit && <span className="text-xs text-muted"> / {p.unit}</span>}</div>
          <span className="rounded-xl bg-gradient-to-br from-acc2 to-acc px-3.5 py-1.5 text-sm font-bold text-white">اطلب الآن</span>
        </div>
      </div>
    </Link>
  );
}

export function ProductCardSkeleton() {
  return (
    <div className="overflow-hidden rounded-[22px] border-[1.5px] border-line bg-panel">
      <div className="sk !rounded-none" style={{ aspectRatio: "16/8" }} />
      <div className="space-y-3 p-4"><div className="sk h-4 w-2/3" /><div className="sk h-16" /><div className="sk h-8 w-1/2" /></div>
    </div>
  );
}
