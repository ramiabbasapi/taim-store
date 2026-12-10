import Link from "next/link";
import Image from "next/image";

export type CatCard = { id: number; title: string; emoji: string | null; c1: string | null; c2: string | null; image_url?: string | null };

function localCategoryImage(title: string) {
  const value = title.trim().toLocaleLowerCase();
  if (value.includes("دردشة") || value.includes("chat")) return "/images/categories/chat-apps.png";
  if (value.includes("ألعاب") || value.includes("العاب") || value.includes("game")) return "/images/categories/games.png";
  if (value.includes("بطاقات") || value.includes("cards")) return "/images/categories/cards.png";
  if (value.includes("ذكاء") || value.includes("artificial") || value === "ai" || value.includes(" ai ")) return "/images/categories/ai.png";
  return null;
}

export function CategoryCard({ c }: { c: CatCard }) {
  const image = localCategoryImage(c.title) ?? c.image_url ?? null;
  return (
    <Link href={`/products?cat=${c.id}`} className="cat-card">
      <span className="cat-art" style={{ background: `linear-gradient(135deg, ${c.c1 ?? "#5b4ce1"}, ${c.c2 ?? "#22d3ee"})` }}>
        {image ? <Image src={image} alt="" fill unoptimized sizes="(max-width:640px) 45vw, 240px" /> : <span className="cat-emoji" aria-hidden="true">{c.emoji ?? "🎮"}</span>}
      </span>
      <span>{c.title}</span>
    </Link>
  );
}
