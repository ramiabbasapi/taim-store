import { ProductCardSkeleton } from "@/components/ProductCard";

export default function Loading() {
  return (
    <div>
      <div className="sk h-8 w-40" />
      <div className="mt-4 flex gap-2">{[0, 1, 2, 3].map((i) => <div key={i} className="sk h-9 w-24" style={{ borderRadius: 99 }} />)}</div>
      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{[0, 1, 2, 3, 4, 5, 6, 7].map((i) => <ProductCardSkeleton key={i} />)}</div>
    </div>
  );
}
