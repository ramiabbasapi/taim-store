import { randomUUID } from "node:crypto";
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
  const { data: p } = await sb.from("products").select("id,name,description_ar,unit,unit_price,min_qty,max_qty,target_label,requirements_ar").eq("id", id.data).eq("active", true).eq("is_archived", false).maybeSingle();
  if (!p) notFound();
  const { data: vs } = await sb.from("product_variants").select("id,name_ar,price").eq("product_id", p.id).eq("active", true).order("sort");
  return (
    <div className="mx-auto max-w-xl space-y-4">
      <h1 className="text-2xl font-bold">{p.name}</h1>
      {p.description_ar && <p className="text-muted">{p.description_ar}</p>}
      <Card>
        <OrderForm
          p={{ id: p.id, unit: p.unit, unit_price: Number(p.unit_price), min_qty: p.min_qty, max_qty: p.max_qty, target_label: p.target_label }}
          variants={(vs ?? []).map((v) => ({ id: v.id, name_ar: v.name_ar, price: Number(v.price) }))}
          idem={randomUUID()} />
      </Card>
      {p.requirements_ar && <Card><b>المتطلبات</b><p className="text-muted">{p.requirements_ar}</p></Card>}
    </div>
  );
}
