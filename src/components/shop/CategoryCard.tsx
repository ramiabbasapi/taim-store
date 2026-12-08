import Link from "next/link";
import Image from "next/image";

export type CatCard = { id: number; title: string; emoji: string | null; c1: string | null; c2: string | null; image_url?: string | null };

export function CategoryCard({ c }: { c: CatCard }) {
  return (
    <Link href={`/products?cat=${c.id}`} className="cat-card">
      <span className="cat-art" style={{ background: `linear-gradient(135deg, ${c.c1 ?? "#5b4ce1"}, ${c.c2 ?? "#22d3ee"})` }}>
        {c.image_url ? <Image src={c.image_url} alt="" fill unoptimized sizes="(max-width:640px) 45vw, 240px" /> : <span className="cat-emoji" aria-hidden="true">{c.emoji ?? "🎮"}</span>}
      </span>
      <span>{c.title}</span>
    </Link>
  );
}
