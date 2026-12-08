import { randomUUID } from "node:crypto";
import Image from "next/image";
import { notFound } from "next/navigation";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase/server";
import { Card } from "@/components/ui";
import { OrderForm } from "@/components/OrderForm";

export const dynamic = "force-dynamic";

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const id = z.coerce.number().int().positive().safeParse((await params).id);
  if (!id.success) notFound();
  const sb = await supabaseServer();
  const { data: p } = await sb.from("products").select("id,name,image_url,description_ar,unit,unit_price,min_qty,max_qty,target_label,requirements_ar").eq("id", id.data).eq("active", true).eq("is_archived", false).maybeSingle();
  if (!p) notFound();
  const [{ data: vs }, { data: currencies }, { data: rates }] = await Promise.all([
    sb.from("product_variants").select("id,name_ar,price").eq("product_id", p.id).eq("active", true).order("sort"),
    sb.from("supported_currencies").select("code,name_ar,name_en").eq("enabled", true).order("code"),
    sb.from("exchange_rates").select("rate").eq("base_currency", "USD").eq("quote_currency", "SYP").order("effective_at", { ascending: false }).limit(1),
  ]);
  return (
    <div className="mx-auto max-w-xl space-y-4">
      <h1 className="text-2xl font-bold">{p.name}</h1>
      {p.image_url && <div className="relative aspect-[16/9] overflow-hidden rounded-2xl border border-line"><Image src={p.image_url} alt={p.name} fill unoptimized sizes="(max-width: 640px) 100vw, 600px" className="object-cover"/></div>}
      {p.description_ar && <p className="text-muted">{p.description_ar}</p>}
      <Card>
        <OrderForm
          p={{ id: p.id, unit: p.unit, unit_price: Number(p.unit_price), min_qty: p.min_qty, max_qty: p.max_qty, target_label: p.target_label }}
          variants={(vs ?? []).map((v) => ({ id: v.id, name_ar: v.name_ar, price: Number(v.price) }))}
          idem={randomUUID()}
          currencies={(currencies ?? [{ code: "USD", name_ar: "دولار أمريكي", name_en: "US Dollar" }]).map((c) => ({ code: c.code as "USD" | "SYP", label: c.name_ar || c.name_en || c.code }))}
          exchangeRate={Number(rates?.[0]?.rate ?? 12000)} />
      </Card>
      {p.requirements_ar && <Card><b>المتطلبات</b><p className="text-muted">{p.requirements_ar}</p></Card>}
    </div>
  );
}
