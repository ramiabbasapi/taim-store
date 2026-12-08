import { ProductCardSkeleton } from "@/components/ProductCard";

export default function Loading() {
  return (
    <div>
      <div className="sk" style={{ aspectRatio: "21/8", minHeight: 190, borderRadius: 26 }} />
      <div className="sk mb-4 mt-8 h-6 w-32" />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="sk" style={{ minHeight: 132, borderRadius: 22 }} />)}</div>
      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <ProductCardSkeleton key={i} />)}</div>
    </div>
  );
}
